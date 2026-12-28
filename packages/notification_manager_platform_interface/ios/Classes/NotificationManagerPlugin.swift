import Flutter
import UIKit
import UserNotifications

/// iOS native engine for NotificationManager.
///
/// Handles method calls on `dev.notificationmanager/sdk` and emits events on
/// `dev.notificationmanager/events`. Payloads arrive already normalised by the shared
/// protocol parser; this engine builds and schedules `UNNotificationRequest`s,
/// manages categories/actions, attachments, badge counts, local dedup and the
/// audio notification player.
public class NotificationManagerPlugin: NSObject, FlutterPlugin, FlutterStreamHandler {
    private static let methodChannelName = "dev.notificationmanager/sdk"
    private static let eventChannelName = "dev.notificationmanager/events"

    private static var shared: NotificationManagerPlugin?

    private let defaults = UserDefaults.standard
    private let center = UNUserNotificationCenter.current()

    private static let keyDedupWindow = "notification_manager_ios_dedup_window_ms"
    private static let keyAllowInsecure = "notification_manager_ios_allow_insecure_urls"
    private static let keyAudioMaxCache = "notification_manager_ios_audio_max_cache_bytes"
    private static let keyAudioMaxFile = "notification_manager_ios_audio_max_file_bytes"

    // MARK: - Registration

    public static func register(with registrar: FlutterPluginRegistrar) {
        let instance = NotificationManagerPlugin()
        shared = instance
        let methodChannel = FlutterMethodChannel(
            name: methodChannelName,
            binaryMessenger: registrar.messenger()
        )
        registrar.addMethodCallDelegate(instance, channel: methodChannel)
        let eventChannel = FlutterEventChannel(
            name: eventChannelName,
            binaryMessenger: registrar.messenger()
        )
        eventChannel.setStreamHandler(instance)
        if Thread.isMainThread {
            NotificationManagerNotificationCenterProxy.install()
        } else {
            DispatchQueue.main.async {
                NotificationManagerNotificationCenterProxy.install()
            }
        }
    }

    // MARK: - FlutterStreamHandler

    public func onListen(
        withArguments arguments: Any?,
        eventSink events: @escaping FlutterEventSink
    ) -> FlutterError? {
        NotificationManagerEventEmitter.shared.attach(sink: events)
        return nil
    }

    public func onCancel(withArguments arguments: Any?) -> FlutterError? {
        NotificationManagerEventEmitter.shared.detach()
        return nil
    }

    // MARK: - Method dispatch

    public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        switch call.method {
        case "initialize":
            handleInitialize(call.arguments, result: result)
        case "requestPermission":
            handleRequestPermission(result: result)
        case "getPermissionStatus":
            currentPermissionStatus { status in result(status) }
        case "openNotificationSettings":
            handleOpenNotificationSettings(result: result)
        case "showLocalNotification":
            handleShowLocalNotification(call.arguments, result: result)
        case "scheduleLocalNotification":
            handleScheduleLocalNotification(call.arguments, result: result)
        case "cancelLocalNotification":
            handleCancelLocalNotification(call.arguments, result: result)
        case "cancelAllLocalNotifications":
            handleCancelAllLocalNotifications(result: result)
        case "getPendingLocalNotifications":
            handleGetPendingLocalNotifications(result: result)
        case "createNotificationChannel", "deleteNotificationChannel":
            result(nil)
        case "getNotificationChannels":
            // iOS has no notification channel abstraction.
            result([Any]())
        case "setBadgeCount":
            handleSetBadgeCount(call.arguments, result: result)
        case "getBadgeCount":
            result(NSNumber(value: currentBadgeCount()))
        case "getInitialNotification":
            result(NotificationManagerShared.consumeInitialTap())
        case "audioPlay":
            handleAudioPlay(call.arguments, result: result)
        case "audioPause":
            NotificationManagerAudioPlayer.shared.pause()
            result(NotificationManagerAudioPlayer.shared.stateMap)
        case "audioResume":
            NotificationManagerAudioPlayer.shared.resume()
            result(NotificationManagerAudioPlayer.shared.stateMap)
        case "audioStop":
            NotificationManagerAudioPlayer.shared.stop()
            result(NotificationManagerAudioPlayer.shared.stateMap)
        case "audioSeek":
            handleAudioSeek(call.arguments, result: result)
        case "audioGetState":
            result(NotificationManagerAudioPlayer.shared.stateMap)
        default:
            result(FlutterMethodNotImplemented)
        }
    }

    // MARK: - Configuration

    private func handleInitialize(_ args: Any?, result: @escaping FlutterResult) {
        guard let config = args as? [String: Any] else {
            result(FlutterError(code: "invalid_arg", message: "config must be a map", details: nil))
            return
        }
        let dedupWindow = NotificationManagerShared.optionalInt64(config["dedupWindowMs"]) ?? 300_000
        defaults.set(
            NSNumber(value: max(0, dedupWindow)),
            forKey: NotificationManagerPlugin.keyDedupWindow
        )
        defaults.set(
            NotificationManagerShared.optionalBool(config["allowInsecureUrls"]) ?? false,
            forKey: NotificationManagerPlugin.keyAllowInsecure
        )
        if let audio = config["audio"] as? [String: Any] {
            if let maxCache = NotificationManagerShared.optionalInt64(audio["maxCacheBytes"]) {
                defaults.set(NSNumber(value: max(0, maxCache)), forKey: NotificationManagerPlugin.keyAudioMaxCache)
            }
            if let maxFile = NotificationManagerShared.optionalInt64(audio["maxFileBytes"]) {
                defaults.set(NSNumber(value: max(0, maxFile)), forKey: NotificationManagerPlugin.keyAudioMaxFile)
            }
            if NotificationManagerShared.optionalBool(audio["allowInsecureUrls"]) == true {
                defaults.set(true, forKey: NotificationManagerPlugin.keyAllowInsecure)
            }
        }
        if Thread.isMainThread {
            NotificationManagerNotificationCenterProxy.install()
        } else {
            DispatchQueue.main.async { NotificationManagerNotificationCenterProxy.install() }
        }
        result(nil)
    }

    // MARK: - Permissions

    private func currentPermissionStatus(completion: @escaping (String) -> Void) {
        center.getNotificationSettings { settings in
            let status: String
            switch settings.authorizationStatus {
            case .authorized, .ephemeral:
                status = "granted"
            case .provisional:
                status = "provisional"
            case .denied:
                status = "denied"
            case .notDetermined:
                status = "not_determined"
            @unknown default:
                status = "denied"
            }
            DispatchQueue.main.async { completion(status) }
        }
    }

    private func handleRequestPermission(result: @escaping FlutterResult) {
        center.requestAuthorization(options: [.alert, .badge, .sound]) { _, _ in
            self.currentPermissionStatus { status in
                result(status)
            }
        }
    }

    private func handleOpenNotificationSettings(result: @escaping FlutterResult) {
        guard let url = URL(string: UIApplication.openSettingsURLString) else {
            result(nil)
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { _ in
                result(nil)
            }
        }
    }

    // MARK: - Local notifications

    private func allowInsecureUrls() -> Bool {
        NotificationManagerShared.userDefaultsBool(NotificationManagerPlugin.keyAllowInsecure, default: false)
    }

    private func dedupWindowMs() -> Int64 {
        NotificationManagerShared.userDefaultsInt64(NotificationManagerPlugin.keyDedupWindow, default: 300_000)
    }

    private func isDuplicate(id: String) -> Bool {
        let window = dedupWindowMs()
        guard window > 0 else { return false }
        guard let ledger = defaults.dictionary(forKey: NotificationManagerShared.defaultsDedupKey),
              let last = (ledger[id] as? NSNumber)?.int64Value else {
            return false
        }
        let now = NotificationManagerShared.nowMs()
        let elapsed = now - last
        return last > 0 && elapsed >= 0 && elapsed < window
    }

    private func markShown(id: String) {
        let now = NotificationManagerShared.nowMs()
        let window = dedupWindowMs()
        var ledger = defaults.dictionary(forKey: NotificationManagerShared.defaultsDedupKey) ?? [:]
        if ledger.count > 50 {
            let cutoff = now - max(window, 60_000)
            ledger = ledger.filter { (($0.value as? NSNumber)?.int64Value ?? 0) > cutoff }
        }
        ledger[id] = NSNumber(value: now)
        defaults.set(ledger, forKey: NotificationManagerShared.defaultsDedupKey)
    }

    private func resolveSound(_ name: String) -> UNNotificationSound? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed == "none" || trimmed == "silent" {
            return nil
        }
        if trimmed.isEmpty || trimmed == "default" {
            return .default
        }
        // Custom sounds must be bundled with the app (iOS restriction).
        if Bundle.main.path(forResource: trimmed, ofType: nil) != nil {
            return UNNotificationSound(named: UNNotificationSoundName(trimmed))
        }
        for ext in ["caf", "aiff", "wav", "mp3", "m4a"] {
            if Bundle.main.url(forResource: trimmed, withExtension: ext) != nil {
                return UNNotificationSound(
                    named: UNNotificationSoundName("\(trimmed).\(ext)")
                )
            }
        }
        return .default
    }

    private func buildContent(
        payload: [String: Any],
        id: String,
        scheduledAtMs: Int64?,
        completion: @escaping (UNMutableNotificationContent) -> Void
    ) {
        let content = UNMutableNotificationContent()
        let title = (payload["title"] as? String) ?? ""
        content.title = title.isEmpty ? "Notification Manager" : title
        content.body = (payload["body"] as? String) ?? ""

        let soundName = (payload["sound"] as? String) ?? "default"
        content.sound = resolveSound(soundName)

        if let badge = NotificationManagerShared.optionalInt64(payload["badge"]), badge >= 0 {
            content.badge = NSNumber(value: badge)
        }
        if let group = payload["group"] as? String, !group.isEmpty {
            content.threadIdentifier = group
        }

        var userInfo: [AnyHashable: Any] = [
            NotificationManagerShared.localKey: true,
            NotificationManagerShared.idKey: id,
        ]
        if let safePayload = NotificationManagerShared.plistSafe(payload) as? [String: Any] {
            userInfo[NotificationManagerShared.payloadKey] = safePayload
        }
        if let scheduledAtMs = scheduledAtMs {
            userInfo[NotificationManagerShared.scheduledAtKey] = NSNumber(value: scheduledAtMs)
        }
        content.userInfo = userInfo

        let finish: () -> Void = {
            self.attachImageIfNeeded(payload: payload, content: content) {
                completion(content)
            }
        }

        let actions = Self.parseActions(payload["actions"])
        if actions.isEmpty {
            finish()
            return
        }
        let categoryId = "notification_manager_\(id)"
        let category = UNNotificationCategory(
            identifier: categoryId,
            actions: actions,
            intentIdentifiers: [],
            options: []
        )
        center.getNotificationCategories { existing in
            var categories = existing
            let replaced = categories.filter { $0.identifier != categoryId }
            categories = replaced
            categories.insert(category)
            self.center.setNotificationCategories(categories)
            DispatchQueue.main.async {
                content.categoryIdentifier = categoryId
                finish()
            }
        }
    }

    private static func parseActions(_ raw: Any?) -> [UNNotificationAction] {
        guard let entries = raw as? [[String: Any]] else { return [] }
        var actions: [UNNotificationAction] = []
        var seen = Set<String>()
        for entry in entries {
            if actions.count >= 3 { break }
            guard let id = entry["id"] as? String, !id.isEmpty,
                  let title = entry["title"] as? String, !title.isEmpty,
                  !seen.contains(id) else { continue }
            seen.insert(id)
            var options: UNNotificationActionOptions = [.foreground]
            if NotificationManagerShared.optionalBool(entry["destructive"]) == true {
                options.insert(.destructive)
            }
            actions.append(
                UNNotificationAction(identifier: id, title: title, options: options)
            )
        }
        return actions
    }

    private func attachImageIfNeeded(
        payload: [String: Any],
        content: UNMutableNotificationContent,
        completion: @escaping () -> Void
    ) {
        guard let imageUrl = payload["image"] as? String, !imageUrl.isEmpty,
              NotificationManagerImageLoader.isSafeRemoteURL(imageUrl, allowInsecure: allowInsecureUrls()) else {
            completion()
            return
        }
        NotificationManagerImageLoader.download(
            imageUrl,
            allowInsecure: allowInsecureUrls(),
            timeout: 6
        ) { fileURL in
            guard let fileURL = fileURL else {
                DispatchQueue.main.async { completion() }
                return
            }
            let ext = fileURL.pathExtension.isEmpty ? "jpg" : fileURL.pathExtension
            let destination = FileManager.default.temporaryDirectory
                .appendingPathComponent("notification-manager-attach-\(UUID().uuidString).\(ext)")
            do {
                try FileManager.default.copyItem(at: fileURL, to: destination)
                let attachment = try UNNotificationAttachment(
                    identifier: "notification_manager_image",
                    url: destination,
                    options: nil
                )
                DispatchQueue.main.async {
                    content.attachments = [attachment]
                    completion()
                }
            } catch {
                DispatchQueue.main.async { completion() }
            }
        }
    }

    private func enqueueLocal(
        payload rawPayload: [String: Any],
        id: String,
        scheduledAtMs: Int64?,
        trigger: UNNotificationTrigger?,
        completion: @escaping (Error?) -> Void
    ) {
        var payload = NotificationManagerShared.stringKeyed(rawPayload)
        if (payload["id"] as? String)?.isEmpty != false {
            payload["id"] = id
        }
        buildContent(
            payload: payload,
            id: id,
            scheduledAtMs: scheduledAtMs
        ) { content in
            let request = UNNotificationRequest(
                identifier: NotificationManagerShared.requestIdentifier(for: id),
                content: content,
                trigger: trigger
            )
            self.center.add(request) { error in
                DispatchQueue.main.async { completion(error) }
            }
        }
    }

    private func payloadId(_ payload: [String: Any]) -> String {
        if let id = payload["id"] as? String, !id.isEmpty {
            return id
        }
        return UUID().uuidString
    }

    private func handleShowLocalNotification(_ args: Any?, result: @escaping FlutterResult) {
        guard let request = args as? [String: Any],
              let rawPayload = request["payload"] as? [String: Any] else {
            result(FlutterError(code: "invalid_arg", message: "payload is required", details: nil))
            return
        }
        let payload = NotificationManagerShared.stringKeyed(rawPayload)
        let id = payloadId(payload)
        currentPermissionStatus { status in
            guard status == "granted" || status == "provisional" else {
                result([
                    "displayed": false,
                    "deduped": false,
                    "error": "permission_denied",
                ])
                return
            }
            if self.isDuplicate(id: id) {
                result(["displayed": false, "deduped": true])
                return
            }
            self.enqueueLocal(
                payload: payload,
                id: id,
                scheduledAtMs: nil,
                trigger: nil
            ) { error in
                if let error = error {
                    result([
                        "displayed": false,
                        "deduped": false,
                        "error": "show_failed",
                        "message": error.localizedDescription,
                    ])
                    return
                }
                self.markShown(id: id)
                result([
                    "displayed": true,
                    "deduped": false,
                    "notification_id": id,
                ])
            }
        }
    }

    private func handleScheduleLocalNotification(_ args: Any?, result: @escaping FlutterResult) {
        guard let request = args as? [String: Any],
              let rawPayload = request["payload"] as? [String: Any] else {
            result(FlutterError(code: "invalid_arg", message: "payload is required", details: nil))
            return
        }
        let payload = NotificationManagerShared.stringKeyed(rawPayload)
        let id = payloadId(payload)
        let scheduledAtMs = NotificationManagerShared.optionalInt64(request["scheduled_at_ms"]) ?? 0
        let now = NotificationManagerShared.nowMs()
        let delaySeconds = Double(scheduledAtMs - now) / 1000.0
        let isImmediate = scheduledAtMs <= now || delaySeconds < 0.1
        let trigger: UNNotificationTrigger? = isImmediate
            ? nil
            : UNTimeIntervalNotificationTrigger(timeInterval: delaySeconds, repeats: false)
        enqueueLocal(
            payload: payload,
            id: id,
            scheduledAtMs: isImmediate ? nil : scheduledAtMs,
            trigger: trigger
        ) { error in
            if let error = error {
                result(FlutterError(
                    code: "schedule_failed",
                    message: error.localizedDescription,
                    details: nil
                ))
            } else {
                result(nil)
            }
        }
    }

    private func extractId(_ args: Any?) -> String? {
        if let map = args as? [String: Any] {
            return map["id"] as? String
        }
        if let id = args as? String {
            return id
        }
        return nil
    }

    private func handleCancelLocalNotification(_ args: Any?, result: @escaping FlutterResult) {
        guard let id = extractId(args), !id.isEmpty else {
            result(FlutterError(code: "invalid_arg", message: "id is required", details: nil))
            return
        }
        let identifier = NotificationManagerShared.requestIdentifier(for: id)
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
        result(nil)
    }

    private func handleCancelAllLocalNotifications(result: @escaping FlutterResult) {
        center.removeAllPendingNotificationRequests()
        center.getDeliveredNotifications { notifications in
            let identifiers = notifications
                .filter { NotificationManagerShared.isLocalContent($0.request.content) }
                .map { $0.request.identifier }
            if !identifiers.isEmpty {
                self.center.removeDeliveredNotifications(withIdentifiers: identifiers)
            }
            DispatchQueue.main.async { result(nil) }
        }
    }

    private func handleGetPendingLocalNotifications(result: @escaping FlutterResult) {
        center.getPendingNotificationRequests { requests in
            var items: [[String: Any]] = []
            for request in requests {
                let content = request.content
                guard NotificationManagerShared.isLocalContent(content),
                      let payload = NotificationManagerShared.payload(from: content) else {
                    continue
                }
                var entry: [String: Any] = ["payload": payload]
                let scheduled = NotificationManagerShared.optionalInt64(
                    content.userInfo[NotificationManagerShared.scheduledAtKey]
                ) ?? 0
                entry["scheduled_at_ms"] = NSNumber(value: scheduled)
                items.append(entry)
            }
            DispatchQueue.main.async { result(items) }
        }
    }

    // MARK: - Badge

    private func currentBadgeCount() -> Int {
        if let value = defaults.object(forKey: NotificationManagerShared.defaultsBadgeKey) as? NSNumber {
            return max(0, value.intValue)
        }
        return 0
    }

    private func handleSetBadgeCount(_ args: Any?, result: @escaping FlutterResult) {
        let count = max(0, Int(NotificationManagerShared.optionalInt64(
            (args as? [String: Any])?["count"]
        ) ?? 0))
        defaults.set(NSNumber(value: count), forKey: NotificationManagerShared.defaultsBadgeKey)
        if #available(iOS 16.0, *) {
            center.setBadgeCount(count) { _ in }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = count
            }
        }
        result(nil)
    }

    // MARK: - Audio

    private func handleAudioPlay(_ args: Any?, result: @escaping FlutterResult) {
        guard let request = args as? [String: Any] else {
            result(FlutterError(code: "invalid_arg", message: "request must be a map", details: nil))
            return
        }
        NotificationManagerAudioPlayer.shared.play(request: request)
        result(NotificationManagerAudioPlayer.shared.stateMap)
    }

    private func handleAudioSeek(_ args: Any?, result: @escaping FlutterResult) {
        let position = Int(NotificationManagerShared.optionalInt64(
            (args as? [String: Any])?["position_ms"]
        ) ?? 0)
        NotificationManagerAudioPlayer.shared.seek(positionMs: position)
        result(NotificationManagerAudioPlayer.shared.stateMap)
    }
}
