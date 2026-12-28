import AVFoundation
import CryptoKit
import Foundation
import MediaPlayer
import UIKit

/// Application-scoped audio notification player for iOS.
///
/// Downloads remote audio to the caches directory under explicit file/cache
/// size limits, plays with `AVAudioPlayer`, publishes lock-screen metadata via
/// `MPNowPlayingInfoCenter` and handles headset / lock-screen controls through
/// `MPRemoteCommandCenter`. Public methods are expected on the main thread;
/// off-main calls are redirected to the main queue where necessary.
final class NotificationManagerAudioPlayer: NSObject, AVAudioPlayerDelegate {
    static let shared = NotificationManagerAudioPlayer()

    private enum Status: String {
        case idle, loading, playing, paused, stopped, completed, error
    }

    private static let defaultMaxFileBytes: Int64 = 25 * 1024 * 1024
    private static let defaultMaxCacheBytes: Int64 = 64 * 1024 * 1024
    private static let artworkMaxBytes = 4 * 1024 * 1024

    private let cacheDirectory: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory())
        let dir = base.appendingPathComponent("notification_manager_audio", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    private var status: Status = .idle
    private var generation = 0
    private var audioId: String?
    private var currentUrl: String?
    private var currentTitle: String?
    private var currentArtist: String?
    private var currentAlbum: String?
    private var currentArtworkUrl: String?
    private var durationMs: Int = 0
    private var lastPositionMs: Int = 0
    private var pendingSeekMs: Int?
    private var loop = false
    private var errorCode: String?
    private var errorMessage: String?
    private var player: AVAudioPlayer?
    private var downloadTask: URLSessionDownloadTask?
    private var downloadSession: URLSession?
    private var artworkTask: URLSessionDataTask?
    private var artworkImage: MPMediaItemArtwork?
    private var commandsConfigured = false

    private override init() {
        super.init()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: nil
        )
    }

    // MARK: - State

    /// Current playback state as a channel-safe map.
    var stateMap: [String: Any] {
        let position: Int
        switch status {
        case .playing, .paused:
            position = currentPositionMs()
        case .completed:
            position = durationMs
        default:
            position = lastPositionMs
        }
        var map: [String: Any] = [
            "status": status.rawValue,
            "position_ms": max(0, position),
            "duration_ms": max(0, durationMs),
        ]
        if let audioId = audioId { map["audio_id"] = audioId }
        if let currentUrl = currentUrl { map["url"] = currentUrl }
        if let currentTitle = currentTitle { map["title"] = currentTitle }
        if let currentArtist = currentArtist { map["artist"] = currentArtist }
        if let currentArtworkUrl = currentArtworkUrl { map["artwork_url"] = currentArtworkUrl }
        if let errorCode = errorCode { map["error_code"] = errorCode }
        if let errorMessage = errorMessage { map["error_message"] = errorMessage }
        return map
    }

    private func currentPositionMs() -> Int {
        if let player = player {
            return Int(max(0, player.currentTime) * 1000.0)
        }
        return lastPositionMs
    }

    private func emitState() {
        NotificationManagerEventEmitter.shared.emit([
            "type": "audio_state",
            "state": stateMap,
        ])
    }

    // MARK: - Public controls

    func play(request: [String: Any]) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.play(request: request) }
            return
        }
        let urlString = request["url"] as? String
        let allowInsecure = NotificationManagerShared.optionalBool(request["allow_insecure_urls"]) ?? false
        let maxFileBytes = max(1024, NotificationManagerShared.optionalInt64(request["max_file_bytes"])
            ?? NotificationManagerAudioPlayer.defaultMaxFileBytes)
        let maxCacheBytes = max(0, NotificationManagerShared.optionalInt64(request["max_cache_bytes"])
            ?? NotificationManagerAudioPlayer.defaultMaxCacheBytes)

        cancelDownload()
        releasePlayer()
        deactivateAudioSession()
        generation += 1
        let gen = generation

        audioId = request["id"] as? String
        currentUrl = urlString
        currentTitle = request["title"] as? String
        currentArtist = request["artist"] as? String
        currentAlbum = request["album"] as? String
        currentArtworkUrl = request["artwork_url"] as? String
        durationMs = max(0, Int(NotificationManagerShared.optionalInt64(request["duration_ms"]) ?? 0))
        loop = NotificationManagerShared.optionalBool(request["loop"]) ?? false
        lastPositionMs = 0
        pendingSeekMs = nil
        errorCode = nil
        errorMessage = nil
        artworkImage = nil

        guard let url = urlString, !url.isEmpty else {
            status = .error
            errorCode = "invalid_url"
            errorMessage = "Audio URL is required"
            emitState()
            updateNowPlaying()
            return
        }
        guard NotificationManagerImageLoader.isSafeRemoteURL(url, allowInsecure: allowInsecure) else {
            status = .error
            errorCode = "unsafe_audio_url"
            errorMessage = "Audio URL must use HTTPS"
            emitState()
            updateNowPlaying()
            return
        }

        status = .loading
        emitState()
        activateAudioSession()
        updateNowPlaying()

        if let cached = cachedFileIfValid(urlString: url, maxFileBytes: maxFileBytes) {
            pruneCache(maxCacheBytes: maxCacheBytes, keeping: cached)
            startPlayback(gen: gen, file: cached)
            return
        }
        download(
            urlString: url,
            gen: gen,
            maxFileBytes: maxFileBytes,
            maxCacheBytes: maxCacheBytes
        )
    }

    func pause() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.pause() }
            return
        }
        guard status == .playing || status == .loading else { return }
        if let player = player {
            lastPositionMs = Int(max(0, player.currentTime) * 1000.0)
            player.pause()
        } else {
            lastPositionMs = currentPositionMs()
        }
        status = .paused
        emitState()
        updateNowPlaying()
    }

    func resume() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.resume() }
            return
        }
        guard status == .paused else { return }
        if let player = player {
            activateAudioSession()
            if player.play() {
                status = .playing
                errorCode = nil
                errorMessage = nil
                emitState()
                updateNowPlaying()
            } else {
                fail(
                    gen: generation,
                    code: "playback_failed",
                    message: "Unable to resume audio playback"
                )
            }
        } else {
            // The download is still in flight: mark loading so its completion
            // starts playback.
            status = .loading
            emitState()
            updateNowPlaying()
        }
    }

    func stop() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.stop() }
            return
        }
        generation += 1
        cancelDownload()
        releasePlayer()
        status = .stopped
        audioId = nil
        currentUrl = nil
        currentTitle = nil
        currentArtist = nil
        currentAlbum = nil
        currentArtworkUrl = nil
        durationMs = 0
        lastPositionMs = 0
        pendingSeekMs = nil
        loop = false
        errorCode = nil
        errorMessage = nil
        artworkImage = nil
        deactivateAudioSession()
        emitState()
        updateNowPlaying()
    }

    func seek(positionMs: Int) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in self?.seek(positionMs: positionMs) }
            return
        }
        var target = max(0, positionMs)
        if durationMs > 0 {
            target = min(target, durationMs)
        }
        lastPositionMs = target
        if let player = player {
            player.currentTime = Double(target) / 1000.0
            pendingSeekMs = nil
        } else if status == .loading {
            pendingSeekMs = target
        }
        emitState()
        updateNowPlaying()
    }

    // MARK: - Download & cache

    private func cachedFileIfValid(urlString: String, maxFileBytes: Int64) -> URL? {
        let target = cacheFileURL(for: urlString)
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: target.path),
              let size = (attrs[.size] as? NSNumber)?.int64Value,
              size > 0, size <= maxFileBytes else {
            if FileManager.default.fileExists(atPath: target.path) {
                try? FileManager.default.removeItem(at: target)
            }
            return nil
        }
        // Touch the access date so LRU eviction keeps recently used files.
        try? FileManager.default.setAttributes(
            [.modificationDate: Date()],
            ofItemAtPath: target.path
        )
        return target
    }

    private func cacheFileURL(for urlString: String) -> URL {
        let digest = SHA256.hash(data: Data(urlString.utf8))
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        let rawExt = (URL(string: urlString)?.pathExtension ?? "").lowercased()
        let isValidExt = rawExt.count >= 1 && rawExt.count <= 5
            && rawExt.allSatisfy { $0.isLetter || $0.isNumber }
        return cacheDirectory.appendingPathComponent(hex + (isValidExt ? ".\(rawExt)" : ".audio"))
    }

    private func pruneCache(maxCacheBytes: Int64, keeping keep: URL) {
        let fm = FileManager.default
        guard let files = try? fm.contentsOfDirectory(
            at: cacheDirectory,
            includingPropertiesForKeys: [.contentModificationDateKey, .fileSizeKey],
            options: [.skipsHiddenFiles]
        ) else { return }
        let others = files.filter { $0.lastPathComponent != keep.lastPathComponent }
        if maxCacheBytes <= 0 {
            for file in others { try? fm.removeItem(at: file) }
            return
        }
        let keepSize: Int64 = {
            guard let values = try? keep.resourceValues(forKeys: [.fileSizeKey]),
                  let size = values.fileSize else { return 0 }
            return Int64(size)
        }()
        var entries: [(url: URL, size: Int64, modified: Date)] = []
        for url in others {
            guard let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey]) else {
                continue
            }
            entries.append((
                url: url,
                size: Int64(values.fileSize ?? 0),
                modified: values.contentModificationDate ?? Date.distantPast
            ))
        }
        var total = keepSize + entries.reduce(Int64(0)) { $0 + $1.size }
        if total <= maxCacheBytes { return }
        entries.sort { $0.modified < $1.modified }
        for entry in entries {
            if total <= maxCacheBytes { break }
            do {
                try fm.removeItem(at: entry.url)
                total -= entry.size
            } catch {
                // Ignore files that cannot be removed.
            }
        }
    }

    private func download(
        urlString: String,
        gen: Int,
        maxFileBytes: Int64,
        maxCacheBytes: Int64
    ) {
        guard let url = URL(string: urlString) else {
            fail(gen: gen, code: "invalid_url", message: "Malformed audio URL")
            return
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session = URLSession(configuration: config)
        downloadSession = session
        let task = session.downloadTask(with: url) { [weak self] tempURL, response, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                session.finishTasksAndInvalidate()
                guard self.generation == gen,
                      self.status == .loading || self.status == .paused else {
                    if let tempURL = tempURL {
                        try? FileManager.default.removeItem(at: tempURL)
                    }
                    return
                }
                self.downloadTask = nil
                self.downloadSession = nil
                if let error = error {
                    let nsError = error as NSError
                    let timedOut = nsError.domain == NSURLErrorDomain
                        && nsError.code == NSURLErrorTimedOut
                    self.fail(
                        gen: gen,
                        code: timedOut ? "download_timeout" : "download_failed",
                        message: error.localizedDescription
                    )
                    return
                }
                if let http = response as? HTTPURLResponse,
                   !(200...299).contains(http.statusCode) {
                    self.fail(gen: gen, code: "download_failed", message: "HTTP \(http.statusCode)")
                    return
                }
                guard let tempURL = tempURL else {
                    self.fail(gen: gen, code: "download_failed", message: "Empty audio response")
                    return
                }
                defer { try? FileManager.default.removeItem(at: tempURL) }
                let attrs = try? FileManager.default.attributesOfItem(atPath: tempURL.path)
                let size = (attrs?[.size] as? NSNumber)?.int64Value ?? 0
                if size > maxFileBytes {
                    self.fail(
                        gen: gen,
                        code: "file_too_large",
                        message: "Audio file exceeds max_file_bytes"
                    )
                    return
                }
                if size <= 0 {
                    self.fail(gen: gen, code: "download_failed", message: "Empty audio response")
                    return
                }
                let target = self.cacheFileURL(for: urlString)
                do {
                    if FileManager.default.fileExists(atPath: target.path) {
                        try FileManager.default.removeItem(at: target)
                    }
                    try FileManager.default.moveItem(at: tempURL, to: target)
                } catch {
                    self.fail(
                        gen: gen,
                        code: "cache_error",
                        message: "Unable to cache audio: \(error.localizedDescription)"
                    )
                    return
                }
                self.pruneCache(maxCacheBytes: maxCacheBytes, keeping: target)
                self.startPlayback(gen: gen, file: target)
            }
        }
        downloadTask = task
        task.resume()
    }

    private func startPlayback(gen: Int, file: URL) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.startPlayback(gen: gen, file: file)
            }
            return
        }
        guard generation == gen, status == .loading || status == .paused else { return }
        downloadTask = nil
        downloadSession = nil
        releasePlayer()
        do {
            let newPlayer = try AVAudioPlayer(contentsOf: file)
            newPlayer.delegate = self
            newPlayer.numberOfLoops = loop ? -1 : 0
            newPlayer.prepareToPlay()
            player = newPlayer
            let actual = Int(newPlayer.duration * 1000.0)
            if actual > 0 { durationMs = actual }
            if let pending = pendingSeekMs {
                let upper = durationMs > 0 ? durationMs : pending
                let clamped = min(max(0, pending), upper)
                newPlayer.currentTime = Double(clamped) / 1000.0
                lastPositionMs = clamped
                pendingSeekMs = nil
            }
            if status == .loading {
                activateAudioSession()
                if newPlayer.play() {
                    status = .playing
                    errorCode = nil
                    errorMessage = nil
                } else {
                    status = .error
                    errorCode = "playback_failed"
                    errorMessage = "Unable to start audio playback"
                    player = nil
                }
            }
        } catch {
            fail(gen: gen, code: "playback_failed", message: error.localizedDescription)
            return
        }
        emitState()
        updateNowPlaying()
        loadArtworkIfNeeded(gen: gen)
    }

    private func releasePlayer() {
        player?.stop()
        player?.delegate = nil
        player = nil
    }

    private func cancelDownload() {
        downloadTask?.cancel()
        downloadTask = nil
        downloadSession?.invalidateAndCancel()
        downloadSession = nil
        artworkTask?.cancel()
        artworkTask = nil
    }

    private func fail(gen: Int, code: String, message: String) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.fail(gen: gen, code: code, message: message)
            }
            return
        }
        guard generation == gen else { return }
        status = .error
        errorCode = code
        errorMessage = message
        lastPositionMs = 0
        pendingSeekMs = nil
        cancelDownload()
        releasePlayer()
        deactivateAudioSession()
        emitState()
        updateNowPlaying()
    }

    // MARK: - AVAudioPlayerDelegate

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.handlePlayerFinished(player, successfully: flag)
            }
            return
        }
        handlePlayerFinished(player, successfully: flag)
    }

    private func handlePlayerFinished(_ finished: AVAudioPlayer, successfully flag: Bool) {
        guard let current = player, current === finished else { return }
        if loop {
            finished.currentTime = 0
            finished.play()
            return
        }
        if !flag {
            fail(
                gen: generation,
                code: "playback_failed",
                message: "Audio playback failed"
            )
            return
        }
        lastPositionMs = durationMs
        status = .completed
        errorCode = nil
        errorMessage = nil
        player = nil
        finished.delegate = nil
        deactivateAudioSession()
        emitState()
        updateNowPlaying()
    }

    func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        let message = error?.localizedDescription ?? "Audio decoding failed"
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.fail(gen: self.generation, code: "playback_failed", message: message)
            }
            return
        }
        fail(gen: generation, code: "playback_failed", message: message)
    }

    // MARK: - Audio session & interruptions

    private func activateAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {
            // Playback may still work with the host app's session; failures
            // are surfaced through the player if playback cannot start.
        }
        configureRemoteCommandsIfNeeded()
    }

    private func deactivateAudioSession() {
        try? AVAudioSession.sharedInstance().setActive(
            false,
            options: [.notifyOthersOnDeactivation]
        )
    }

    @objc private func handleInterruption(_ notification: Notification) {
        let info = notification.userInfo
        DispatchQueue.main.async { [weak self] in
            guard let self = self,
                  let rawType = (info?[AVAudioSessionInterruptionTypeKey] as? NSNumber)?.uintValue,
                  let type = AVAudioSession.InterruptionType(rawValue: rawType) else { return }
            if type == .began {
                if self.status == .playing || self.status == .loading {
                    self.pause()
                }
            } else if type == .ended {
                let rawOptions = (info?[AVAudioSessionInterruptionOptionKey] as? NSNumber)?.uintValue ?? 0
                let options = AVAudioSession.InterruptionOptions(rawValue: rawOptions)
                if options.contains(.shouldResume), self.status == .paused {
                    self.resume()
                }
            }
        }
    }

    // MARK: - Remote commands & Now Playing

    private func configureRemoteCommandsIfNeeded() {
        guard !commandsConfigured else { return }
        commandsConfigured = true
        let center = MPRemoteCommandCenter.shared()

        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            return self.onMain {
                guard self.status == .paused else { return .noSuchContent }
                self.resume()
                return self.status == .playing || self.status == .loading
                    ? .success : .commandFailed
            }
        }

        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            return self.onMain {
                guard self.status == .playing || self.status == .loading else {
                    return .noSuchContent
                }
                self.pause()
                return .success
            }
        }

        center.togglePlayPauseCommand.isEnabled = true
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            return self.onMain {
                if self.status == .playing || self.status == .loading {
                    self.pause()
                    return .success
                }
                if self.status == .paused {
                    self.resume()
                    return .success
                }
                return .noSuchContent
            }
        }

        center.stopCommand.isEnabled = true
        center.stopCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            return self.onMain {
                guard self.status == .playing || self.status == .paused
                    || self.status == .loading else {
                    return .noSuchContent
                }
                self.stop()
                return .success
            }
        }

        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let self = self,
                  let positionEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            return self.onMain {
                guard self.status == .playing || self.status == .paused else {
                    return .noSuchContent
                }
                self.seek(positionMs: Int(positionEvent.positionTime * 1000.0))
                return .success
            }
        }
    }

    private func onMain<T>(_ block: () -> T) -> T {
        if Thread.isMainThread { return block() }
        return DispatchQueue.main.sync(execute: block)
    }

    private func updateNowPlaying() {
        let center = MPNowPlayingInfoCenter.default()
        guard status == .loading || status == .playing || status == .paused else {
            center.nowPlayingInfo = nil
            return
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: currentTitle ?? "Audio notification",
            MPNowPlayingInfoPropertyPlaybackRate: status == .playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: Double(currentPositionMs()) / 1000.0,
        ]
        if let artist = currentArtist, !artist.isEmpty {
            info[MPMediaItemPropertyArtist] = artist
        }
        if let album = currentAlbum, !album.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = album
        }
        if durationMs > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = Double(durationMs) / 1000.0
        }
        if let artwork = artworkImage {
            info[MPMediaItemPropertyArtwork] = artwork
        }
        center.nowPlayingInfo = info
    }

    private func loadArtworkIfNeeded(gen: Int) {
        artworkTask?.cancel()
        artworkTask = nil
        guard let artworkUrl = currentArtworkUrl, !artworkUrl.isEmpty else { return }
        let allowInsecure = NotificationManagerShared.userDefaultsBool(
            "notification_manager_ios_allow_insecure_urls",
            default: false
        )
        guard NotificationManagerImageLoader.isSafeRemoteURL(artworkUrl, allowInsecure: allowInsecure),
              let url = URL(string: artworkUrl) else { return }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        let session = URLSession(configuration: config)
        let task = session.dataTask(with: url) { [weak self] data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard let self = self,
                  error == nil,
                  let data = data,
                  data.count <= NotificationManagerAudioPlayer.artworkMaxBytes,
                  let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode),
                  let image = UIImage(data: data) else { return }
            DispatchQueue.main.async {
                guard self.generation == gen, self.currentArtworkUrl == artworkUrl else { return }
                self.artworkImage = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                self.updateNowPlaying()
            }
        }
        artworkTask = task
        task.resume()
    }
}
