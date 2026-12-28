package dev.notificationmanager.flutter

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.MediaPlayer
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

private class AudioLoadException(val code: String, message: String) : Exception(message)

/**
 * Application-scoped audio player for NotificationManager audio notifications.
 *
 * Uses MediaPlayer + MediaSession (lock-screen / headset controls) + a
 * foreground media service. Remote files are downloaded to the app cache with
 * size limits and LRU-style eviction. All playback work happens on a dedicated
 * handler thread; public control methods update the observable state
 * synchronously and post the actual player operation.
 */
class NotificationManagerAudioController private constructor(private val appContext: Context) {

    enum class Status { IDLE, LOADING, PLAYING, PAUSED, STOPPED, COMPLETED, ERROR }

    private val lock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val handlerThread = HandlerThread("NotificationManagerAudio").apply { start() }
    private val handler = Handler(handlerThread.looper)

    private var mediaPlayer: MediaPlayer? = null
    private var prepared = false
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var legacyFocusListener: AudioManager.OnAudioFocusChangeListener? = null

    private var generation = 0L
    private var status: Status = Status.IDLE
    private var currentAudioId: String? = null
    private var currentUrl: String? = null
    private var currentTitle: String? = null
    private var currentArtist: String? = null
    private var currentAlbum: String? = null
    private var currentArtworkUrl: String? = null
    private var currentDurationMs: Long = 0L
    private var lastPositionMs: Long = 0L
    private var pendingSeekMs: Long? = null
    private var currentLoop = false
    private var errorCode: String? = null
    private var errorMessage: String? = null

    private val session: MediaSession = MediaSession(appContext, "NotificationManagerAudio").apply {
        setCallback(object : MediaSession.Callback() {
            override fun onPlay() {
                resume()
            }

            override fun onPause() {
                pause()
            }

            override fun onStop() {
                stop()
            }

            override fun onSkipToNext() {
                // Single-item player: no-op.
            }

            override fun onSkipToPrevious() {
                // Single-item player: no-op.
            }
        }, handler)
    }

    companion object {
        private const val AUDIO_CHANNEL_ID = "notification_manager_audio"
        const val FOREGROUND_NOTIFICATION_ID = 0x4e58
        private const val DEFAULT_MAX_FILE_BYTES = 25L * 1024 * 1024
        private const val DEFAULT_MAX_CACHE_BYTES = 64L * 1024 * 1024

        @Volatile
        private var instance: NotificationManagerAudioController? = null

        @JvmStatic
        fun get(context: Context): NotificationManagerAudioController {
            instance?.let { return it }
            synchronized(this) {
                instance?.let { return it }
                val created = NotificationManagerAudioController(context.applicationContext)
                instance = created
                return created
            }
        }
    }

    /** Current playback state as a map for the method channel and events. */
    val stateMap: Map<String, Any?>
        get() = synchronized(lock) {
            val position = when (status) {
                Status.PLAYING, Status.PAUSED -> currentPositionLocked()
                Status.COMPLETED -> currentDurationMs
                else -> lastPositionMs
            }
            val map = LinkedHashMap<String, Any?>()
            map["status"] = status.name.lowercase()
            map["audio_id"] = currentAudioId
            map["url"] = currentUrl
            map["title"] = currentTitle
            map["artist"] = currentArtist
            map["artwork_url"] = currentArtworkUrl
            map["position_ms"] = position.coerceAtLeast(0L)
            map["duration_ms"] = currentDurationMs.coerceAtLeast(0L)
            map["error_code"] = errorCode
            map["error_message"] = errorMessage
            map
        }

    private fun currentPositionLocked(): Long {
        if (prepared) {
            try {
                mediaPlayer?.let { return it.currentPosition.toLong() }
            } catch (_: Exception) {
                // Fall back to the last known position.
            }
        }
        return lastPositionMs
    }

    private fun isCurrentLocked(gen: Long): Boolean = generation == gen

    private fun isCurrent(gen: Long): Boolean = synchronized(lock) { isCurrentLocked(gen) }

    private fun emitState() {
        val snapshot = stateMap
        NotificationManagerEvents.emit(mapOf("type" to "audio_state", "state" to snapshot))
    }

    private fun postUpdateService() {
        mainHandler.post { NotificationManagerMediaService.update(appContext) }
    }

    private fun postStopService() {
        mainHandler.post { NotificationManagerMediaService.stop(appContext) }
    }

    private fun isAllowedUrl(value: String, allowInsecure: Boolean): Boolean {
        return try {
            val parsed = URL(value)
            val scheme = parsed.protocol.lowercase()
            !parsed.host.isNullOrBlank() && (scheme == "https" || (scheme == "http" && allowInsecure))
        } catch (_: Exception) {
            false
        }
    }

    // ---- public controls ----------------------------------------------------

    fun play(request: Map<*, *>) {
        val url = request["url"] as? String
        val allowInsecure = request["allow_insecure_urls"] as? Boolean ?: false
        val maxFileBytes = ((request["max_file_bytes"] as? Number)?.toLong()
            ?: DEFAULT_MAX_FILE_BYTES).coerceAtLeast(1024L)
        val maxCacheBytes = ((request["max_cache_bytes"] as? Number)?.toLong()
            ?: DEFAULT_MAX_CACHE_BYTES).coerceAtLeast(0L)

        var gen = 0L
        var valid = false
        synchronized(lock) {
            generation += 1
            gen = generation
            pendingSeekMs = null
            errorCode = null
            errorMessage = null
            currentAudioId = request["id"] as? String
            currentUrl = url
            currentTitle = request["title"] as? String
            currentArtist = request["artist"] as? String
            currentAlbum = request["album"] as? String
            currentArtworkUrl = request["artwork_url"] as? String
            currentDurationMs = ((request["duration_ms"] as? Number)?.toLong() ?: 0L).coerceAtLeast(0L)
            currentLoop = request["loop"] as? Boolean ?: false
            lastPositionMs = 0L
            when {
                url.isNullOrBlank() -> {
                    status = Status.ERROR
                    errorCode = "invalid_url"
                    errorMessage = "Audio URL is required"
                }
                !isAllowedUrl(url, allowInsecure) -> {
                    status = Status.ERROR
                    errorCode = "unsafe_audio_url"
                    errorMessage = "Audio URL must use HTTPS"
                }
                else -> {
                    status = Status.LOADING
                }
            }
            valid = status == Status.LOADING
        }

        emitState()
        if (!valid) {
            handler.post {
                releasePlayerOnly(gen)
                abandonAudioFocus()
                syncSession()
            }
            postStopService()
            return
        }

        mainHandler.post { NotificationManagerMediaService.start(appContext) }
        handler.post { loadAndPlay(gen, url!!, allowInsecure, maxFileBytes, maxCacheBytes) }
    }

    fun pause() {
        var changed = false
        synchronized(lock) {
            if (status == Status.PLAYING || status == Status.LOADING) {
                lastPositionMs = currentPositionLocked()
                status = Status.PAUSED
                changed = true
            }
        }
        if (!changed) return
        val gen = synchronized(lock) { generation }
        emitState()
        postUpdateService()
        handler.post {
            if (!isCurrent(gen)) return@post
            try {
                if (prepared && mediaPlayer?.isPlaying == true) {
                    mediaPlayer?.pause()
                }
            } catch (_: Exception) {
            }
            syncSession()
        }
    }

    fun resume() {
        var changed = false
        synchronized(lock) {
            if (status == Status.PAUSED) {
                status = if (prepared) Status.PLAYING else Status.LOADING
                changed = true
            }
        }
        if (!changed) return
        val gen = synchronized(lock) { generation }
        emitState()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O || currentUrl != null) {
            postUpdateService()
        }
        handler.post {
            if (!isCurrent(gen)) return@post
            try {
                if (prepared && mediaPlayer != null && mediaPlayer?.isPlaying != true) {
                    requestAudioFocus()
                    mediaPlayer?.start()
                }
            } catch (_: Exception) {
            }
            syncSession()
        }
    }

    fun stop() {
        val gen: Long
        synchronized(lock) {
            generation += 1
            gen = generation
            status = Status.STOPPED
            currentAudioId = null
            currentUrl = null
            currentTitle = null
            currentArtist = null
            currentAlbum = null
            currentArtworkUrl = null
            currentDurationMs = 0L
            lastPositionMs = 0L
            pendingSeekMs = null
            currentLoop = false
            errorCode = null
            errorMessage = null
        }
        emitState()
        postStopService()
        handler.post {
            releasePlayerOnly(gen)
            abandonAudioFocus()
            syncSession()
        }
    }

    fun seek(positionMs: Int) {
        val target: Long
        synchronized(lock) {
            var requested = positionMs.toLong().coerceAtLeast(0L)
            if (currentDurationMs > 0L && requested > currentDurationMs) requested = currentDurationMs
            target = requested
            lastPositionMs = target
            pendingSeekMs = target
        }
        val gen = synchronized(lock) { generation }
        emitState()
        postUpdateService()
        handler.post {
            if (!isCurrent(gen)) return@post
            try {
                if (prepared) {
                    mediaPlayer?.seekTo(target.toInt())
                    pendingSeekMs = null
                }
            } catch (_: Exception) {
            }
            syncSession()
        }
    }

    // ---- audio thread -------------------------------------------------------

    private fun loadAndPlay(
        gen: Long,
        url: String,
        allowInsecure: Boolean,
        maxFileBytes: Long,
        maxCacheBytes: Long
    ) {
        if (!isCurrent(gen)) return
        releasePlayerOnly(gen)
        if (!isCurrent(gen)) return

        val file: File = try {
            resolveAudioFile(url, allowInsecure, maxFileBytes, maxCacheBytes)
        } catch (e: AudioLoadException) {
            if (isCurrent(gen)) fail(gen, e.code, e.message ?: e.code)
            return
        } catch (e: Exception) {
            if (isCurrent(gen)) fail(gen, "download_failed", e.message ?: "Download failed")
            return
        }
        if (!isCurrent(gen)) return

        val player = MediaPlayer()
        try {
            synchronized(lock) {
                if (!isCurrentLocked(gen)) {
                    player.release()
                    return
                }
            }
            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            player.setDataSource(appContext, Uri.fromFile(file))
            player.setOnCompletionListener {
                if (isCurrent(gen)) handleCompletion(gen)
            }
            player.setOnErrorListener { _, what, extra ->
                if (isCurrent(gen)) {
                    fail(gen, "playback_failed", "MediaPlayer error $what/$extra")
                }
                true
            }
            player.prepare()

            synchronized(lock) {
                if (!isCurrentLocked(gen)) {
                    player.release()
                    return
                }
                mediaPlayer = player
                prepared = true
                val actualDuration = try {
                    player.duration.toLong()
                } catch (_: Exception) {
                    0L
                }
                if (actualDuration > 0L) currentDurationMs = actualDuration
                val pending = pendingSeekMs
                if (pending != null) {
                    try {
                        player.seekTo(pending.coerceAtMost(currentDurationMs.coerceAtLeast(0L)).toInt())
                        lastPositionMs = pending
                    } catch (_: Exception) {
                    }
                    pendingSeekMs = null
                }
                if (status == Status.LOADING || status == Status.PLAYING) {
                    if (requestAudioFocus()) {
                        status = Status.PLAYING
                        player.start()
                    } else {
                        status = Status.ERROR
                        errorCode = "audio_focus_denied"
                        errorMessage = "Audio focus was not granted"
                        prepared = false
                        mediaPlayer = null
                        try {
                            player.release()
                        } catch (_: Exception) {
                        }
                    }
                }
            }
            emitState()
            syncSession()
            val finalStatus = synchronized(lock) { status }
            if (finalStatus == Status.ERROR) {
                postStopService()
            } else {
                postUpdateService()
            }
        } catch (e: Exception) {
            try {
                player.release()
            } catch (_: Exception) {
            }
            synchronized(lock) {
                if (mediaPlayer === player) {
                    mediaPlayer = null
                    prepared = false
                }
            }
            if (isCurrent(gen)) fail(gen, "playback_failed", e.message ?: "Playback failed")
        }
    }

    private fun handleCompletion(gen: Long) {
        val shouldLoop: Boolean
        synchronized(lock) {
            if (!isCurrentLocked(gen)) return
            shouldLoop = currentLoop
        }
        if (shouldLoop) {
            try {
                mediaPlayer?.seekTo(0)
                mediaPlayer?.start()
            } catch (_: Exception) {
                if (isCurrent(gen)) fail(gen, "playback_failed", "Unable to loop audio")
            }
            return
        }
        var finishedPlayer: MediaPlayer? = null
        synchronized(lock) {
            if (!isCurrentLocked(gen)) return
            lastPositionMs = currentDurationMs
            status = Status.COMPLETED
            errorCode = null
            errorMessage = null
            prepared = false
            finishedPlayer = mediaPlayer
            mediaPlayer = null
        }
        try {
            finishedPlayer?.release()
        } catch (_: Exception) {
        }
        abandonAudioFocus()
        emitState()
        syncSession()
        postStopService()
    }

    private fun fail(gen: Long, code: String, message: String) {
        synchronized(lock) {
            if (!isCurrentLocked(gen)) return
            status = Status.ERROR
            errorCode = code
            errorMessage = message
            lastPositionMs = 0L
            pendingSeekMs = null
        }
        releasePlayerOnly(gen)
        abandonAudioFocus()
        emitState()
        syncSession()
        postStopService()
    }

    private fun releasePlayerOnly(gen: Long) {
        // Never release a newer generation's player.
        val player: MediaPlayer?
        synchronized(lock) {
            if (generation != gen) return
            player = mediaPlayer
            mediaPlayer = null
            prepared = false
        }
        try {
            player?.stop()
        } catch (_: Exception) {
        }
        try {
            player?.release()
        } catch (_: Exception) {
        }
    }

    private fun resolveAudioFile(
        urlString: String,
        allowInsecure: Boolean,
        maxFileBytes: Long,
        maxCacheBytes: Long
    ): File {
        val cacheDir = File(appContext.cacheDir, "notification_manager_audio")
        if (!cacheDir.exists() && !cacheDir.mkdirs()) {
            throw AudioLoadException("cache_error", "Unable to create audio cache directory")
        }
        val target = File(cacheDir, cacheKey(urlString))
        if (target.exists() && target.length() > 0 && target.length() <= maxFileBytes) {
            target.setLastModified(System.currentTimeMillis())
            pruneCache(cacheDir, maxCacheBytes, target)
            return target
        }
        if (target.exists()) target.delete()

        var connection: HttpURLConnection? = null
        var temp: File? = null
        try {
            connection = (URL(urlString).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 20_000
                instanceFollowRedirects = true
            }
            val code = connection.responseCode
            if (code !in 200..299) {
                throw AudioLoadException("download_failed", "HTTP $code")
            }
            val declared = connection.contentLengthLong
            if (declared > maxFileBytes) {
                throw AudioLoadException("file_too_large", "Audio file exceeds max_file_bytes")
            }
            temp = File.createTempFile("nx_audio_", ".part", cacheDir)
            var total = 0L
            connection.inputStream.use { input ->
                temp.outputStream().use { output ->
                    val buffer = ByteArray(32 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        total += read
                        if (total > maxFileBytes) {
                            throw AudioLoadException("file_too_large", "Audio file exceeds max_file_bytes")
                        }
                        output.write(buffer, 0, read)
                    }
                }
            }
            if (total <= 0L) {
                throw AudioLoadException("download_failed", "Empty audio response")
            }
            if (!temp.renameTo(target)) {
                temp.copyTo(target, overwrite = true)
                temp.delete()
            }
            temp = null
            target.setLastModified(System.currentTimeMillis())
            pruneCache(cacheDir, maxCacheBytes, target)
            return target
        } catch (e: AudioLoadException) {
            throw e
        } catch (e: java.net.SocketTimeoutException) {
            throw AudioLoadException("download_timeout", "Audio download timed out")
        } catch (e: java.net.MalformedURLException) {
            throw AudioLoadException("invalid_url", "Malformed audio URL")
        } catch (e: java.io.IOException) {
            throw AudioLoadException("download_failed", e.message ?: "Audio download failed")
        } finally {
            connection?.disconnect()
            temp?.let { if (it.exists()) it.delete() }
        }
    }

    private fun cacheKey(urlString: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(urlString.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }
        val extension = try {
            val path = URL(urlString).path
            val ext = path.substringAfterLast('.', "")
            if (ext.matches(Regex("[A-Za-z0-9]{1,5}"))) ".$ext" else ".audio"
        } catch (_: Exception) {
            ".audio"
        }
        return hex + extension
    }

    private fun pruneCache(cacheDir: File, maxCacheBytes: Long, keep: File) {
        if (maxCacheBytes <= 0L) {
            cacheDir.listFiles()?.forEach { if (it.absolutePath != keep.absolutePath) it.delete() }
            return
        }
        val files = cacheDir.listFiles()?.filter { it.isFile && it.name != keep.name } ?: return
        var total = keep.length() + files.sumOf { it.length() }
        if (total <= maxCacheBytes) return
        val oldestFirst = files.sortedBy { it.lastModified() }
        for (file in oldestFirst) {
            if (total <= maxCacheBytes) break
            val length = file.length()
            if (file.delete()) total -= length
        }
        if (keep.length() > maxCacheBytes) {
            // Caller already enforced maxFileBytes; keep the active file so
            // playback can proceed even if the cache budget is smaller.
        }
    }

    // ---- audio focus --------------------------------------------------------

    private fun audioAttributes(): AudioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()

    private fun requestAudioFocus(): Boolean {
        val manager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager = manager
        val listener = AudioManager.OnAudioFocusChangeListener { change ->
            if (change == AudioManager.AUDIOFOCUS_LOSS ||
                change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
            ) {
                handler.post {
                    val shouldPause = synchronized(lock) { status == Status.PLAYING || status == Status.LOADING }
                    if (shouldPause) pause()
                }
            }
        }
        val granted: Int = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(audioAttributes())
                .setOnAudioFocusChangeListener(listener, handler)
                .setWillPauseWhenDucked(false)
                .build()
            focusRequest = request
            manager.requestAudioFocus(request)
        } else {
            legacyFocusListener = listener
            @Suppress("DEPRECATION")
            manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        }
        return granted == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonAudioFocus() {
        val manager = audioManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { manager.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            legacyFocusListener?.let {
                @Suppress("DEPRECATION")
                manager.abandonAudioFocus(it)
            }
            legacyFocusListener = null
        }
    }

    // ---- MediaSession / foreground notification ----------------------------

    private fun syncSession() {
        val snapshot = synchronized(lock) {
            PlaybackSnapshot(
                status = status,
                id = currentAudioId,
                title = currentTitle,
                artist = currentArtist,
                album = currentAlbum,
                artworkUrl = currentArtworkUrl,
                durationMs = currentDurationMs,
                positionMs = when (status) {
                    Status.PLAYING, Status.PAUSED -> currentPositionLocked()
                    Status.COMPLETED -> currentDurationMs
                    else -> lastPositionMs
                }
            )
        }
        try {
            val playbackState = when (snapshot.status) {
                Status.PLAYING -> PlaybackState.STATE_PLAYING
                Status.PAUSED -> PlaybackState.STATE_PAUSED
                Status.LOADING -> PlaybackState.STATE_BUFFERING
                Status.COMPLETED -> PlaybackState.STATE_STOPPED
                Status.ERROR -> PlaybackState.STATE_ERROR
                Status.STOPPED -> PlaybackState.STATE_STOPPED
                Status.IDLE -> PlaybackState.STATE_NONE
            }
            val speed = if (snapshot.status == Status.PLAYING) 1f else 0f
            val actions = PlaybackState.ACTION_PLAY or
                PlaybackState.ACTION_PAUSE or
                PlaybackState.ACTION_PLAY_PAUSE or
                PlaybackState.ACTION_STOP or
                PlaybackState.ACTION_SEEK_TO
            session.setPlaybackState(
                PlaybackState.Builder()
                    .setActions(actions)
                    .setState(playbackState, snapshot.positionMs, speed)
                    .build()
            )
            if (snapshot.id != null) {
                val metadata = MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, snapshot.title ?: "Audio notification")
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, snapshot.artist ?: "")
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, snapshot.album ?: "")
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, snapshot.durationMs)
                    .build()
                session.setMetadata(metadata)
            }
            session.isActive = snapshot.status == Status.LOADING ||
                snapshot.status == Status.PLAYING ||
                snapshot.status == Status.PAUSED
        } catch (_: Exception) {
            // MediaSession is best effort; playback continues without it.
        }
    }

    private data class PlaybackSnapshot(
        val status: Status,
        val id: String?,
        val title: String?,
        val artist: String?,
        val album: String?,
        val artworkUrl: String?,
        val durationMs: Long,
        val positionMs: Long
    )

    /** Builds the media-style foreground notification for the service. */
    fun buildForegroundNotification(): Notification {
        ensureAudioChannel()
        val snapshot = synchronized(lock) {
            Triple(status, currentTitle, currentArtist)
        }
        val currentStatus = snapshot.first
        val title = snapshot.second ?: "Audio notification"
        val text = snapshot.third ?: when (currentStatus) {
            Status.LOADING -> "Loading audio"
            Status.PAUSED -> "Paused"
            Status.PLAYING -> "Playing"
            Status.COMPLETED -> "Finished"
            Status.ERROR -> "Playback failed"
            else -> "NotificationManager Audio"
        }
        val isPlaying = currentStatus == Status.PLAYING || currentStatus == Status.LOADING

        val toggleIntent = Intent(appContext, NotificationManagerMediaService::class.java).apply {
            action = NotificationManagerMediaService.ACTION_TOGGLE
        }
        val togglePending = PendingIntent.getService(
            appContext,
            1,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = Intent(appContext, NotificationManagerMediaService::class.java).apply {
            action = NotificationManagerMediaService.ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            appContext,
            2,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)
        val contentPending = launchIntent?.let {
            PendingIntent.getActivity(
                appContext,
                3,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(appContext, AUDIO_CHANNEL_ID)
        } else {
            Notification.Builder(appContext)
        }
        val appIcon = appContext.applicationInfo.icon
        builder
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(if (appIcon != 0) appIcon else android.R.drawable.ic_media_play)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(currentStatus == Status.LOADING || currentStatus == Status.PLAYING || currentStatus == Status.PAUSED)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
        if (contentPending != null) builder.setContentIntent(contentPending)

        val toggleAction = Notification.Action.Builder(
            if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
            if (isPlaying) "Pause" else "Play",
            togglePending
        ).build()
        val stopAction = Notification.Action.Builder(
            android.R.drawable.ic_delete,
            "Stop",
            stopPending
        ).build()
        builder.addAction(toggleAction)
        builder.addAction(stopAction)

        val style = Notification.MediaStyle()
            .setShowActionsInCompactView(0, 1)
        try {
            style.setMediaSession(session.sessionToken)
        } catch (_: Exception) {
        }
        builder.setStyle(style)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            builder.setPriority(Notification.PRIORITY_LOW)
        }
        return builder.build()
    }

    private fun ensureAudioChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(AUDIO_CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            AUDIO_CHANNEL_ID,
            "Audio playback",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Media controls for NotificationManager audio notifications"
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
        }
        manager.createNotificationChannel(channel)
    }

    // Called by the service when toggling from a notification button.
    fun toggleFromNotification() {
        val current = synchronized(lock) { status }
        when (current) {
            Status.PLAYING, Status.LOADING -> pause()
            Status.PAUSED -> resume()
            else -> {}
        }
    }
}
