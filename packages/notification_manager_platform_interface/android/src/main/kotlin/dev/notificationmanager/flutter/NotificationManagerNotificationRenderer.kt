package dev.notificationmanager.flutter

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Shared configuration and persistence helpers for the Android engine. */
object NotificationManagerPrefs {
    const val NAME = "notification_manager_prefs"
    const val INITIAL_NAME = "notification_manager_initial"

    const val KEY_DEFAULT_CHANNEL = "cfg_default_channel"
    const val KEY_DEFAULT_CHANNEL_NAME = "cfg_default_channel_name"
    const val KEY_DEFAULT_CHANNEL_DESC = "cfg_default_channel_desc"
    const val KEY_DEFAULT_ICON = "cfg_default_icon"
    const val KEY_COLOR = "cfg_color"
    const val KEY_DEDUP_WINDOW_MS = "cfg_dedup_window_ms"
    const val KEY_ALLOW_INSECURE = "cfg_allow_insecure_urls"
    const val KEY_BADGE = "badge_count"

    const val DEDUP_PREFIX = "dedup:"
    const val PENDING_PREFIX = "pending:"
    const val PENDING_AT_SUFFIX = "_at"

    const val DEFAULT_CHANNEL_ID = "notification_manager_default"
    const val DEFAULT_DEDUP_WINDOW_MS = 5L * 60 * 1000

    fun defaultChannelId(context: Context): String =
        context.getSharedPreferences(NAME, Context.MODE_PRIVATE)
            .getString(KEY_DEFAULT_CHANNEL, null) ?: DEFAULT_CHANNEL_ID

    fun dedupWindowMs(context: Context): Long =
        context.getSharedPreferences(NAME, Context.MODE_PRIVATE)
            .getLong(KEY_DEDUP_WINDOW_MS, DEFAULT_DEDUP_WINDOW_MS)

    fun allowInsecureUrls(context: Context): Boolean =
        context.getSharedPreferences(NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_ALLOW_INSECURE, false)

    fun parsePayload(json: String?): JSONObject? {
        if (json.isNullOrEmpty()) return null
        return try {
            JSONObject(json)
        } catch (_: Exception) {
            null
        }
    }

    fun mapToJsonObject(map: Map<*, *>): JSONObject {
        val obj = JSONObject()
        for ((key, value) in map) {
            if (key is String) obj.put(key, toJsonValue(value))
        }
        return obj
    }

    private fun toJsonValue(value: Any?): Any = when (value) {
        null -> JSONObject.NULL
        is Map<*, *> -> mapToJsonObject(value)
        is List<*> -> JSONArray().also { array ->
            for (item in value) array.put(toJsonValue(item))
        }
        else -> value
    }

    fun jsonToMap(obj: JSONObject?): Map<String, Any?>? {
        if (obj == null) return null
        val result = LinkedHashMap<String, Any?>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            result[key] = jsonValue(obj.opt(key))
        }
        return result
    }

    private fun jsonValue(value: Any?): Any? = when (value) {
        null, JSONObject.NULL -> null
        is JSONObject -> jsonToMap(value)
        is JSONArray -> {
            val list = ArrayList<Any?>(value.length())
            for (i in 0 until value.length()) list.add(jsonValue(value.opt(i)))
            list
        }
        else -> value
    }

    fun putPayloadExtras(intent: Intent, payloadJson: String, id: String, actionId: String, fromLocal: Boolean) {
        intent.putExtra("notification_manager_payload", payloadJson)
        intent.putExtra("notification_manager_id", id)
        intent.putExtra("notification_manager_action_id", actionId)
        intent.putExtra("notification_manager_from_local", fromLocal)
    }

    fun readPayloadExtras(intent: Intent?): Map<String, Any?>? {
        val payloadJson = intent?.getStringExtra("notification_manager_payload") ?: return null
        val payload = parsePayload(payloadJson)?.let { jsonToMap(it) } ?: return null
        val id = intent.getStringExtra("notification_manager_id")
        val actionId = intent.getStringExtra("notification_manager_action_id")?.takeIf { it.isNotEmpty() }
        val fromLocal = intent.getBooleanExtra("notification_manager_from_local", false)
        val map = LinkedHashMap<String, Any?>()
        map["type"] = "notification_tap"
        map["payload"] = payload
        map["notification_id"] = id ?: (payload["id"] as? String)
        map["from_local"] = fromLocal
        if (actionId != null) map["action_id"] = actionId
        return map
    }

    fun saveInitialTap(
        context: Context,
        payloadJson: String,
        id: String,
        actionId: String?,
        fromLocal: Boolean
    ) {
        context.getSharedPreferences(INITIAL_NAME, Context.MODE_PRIVATE).edit().apply {
            putString("payload_json", payloadJson)
            putString("notification_id", id)
            putString("action_id", actionId ?: "")
            putBoolean("from_local", fromLocal)
            apply()
        }
    }

    fun consumeInitialTap(context: Context): Map<String, Any?>? {
        val prefs = context.getSharedPreferences(INITIAL_NAME, Context.MODE_PRIVATE)
        val payloadJson = prefs.getString("payload_json", null) ?: return null
        val actionId = prefs.getString("action_id", null)?.takeIf { it.isNotEmpty() }
        val fromLocal = prefs.getBoolean("from_local", false)
        val id = prefs.getString("notification_id", null)
        prefs.edit().clear().apply()

        val payload = parsePayload(payloadJson)?.let { jsonToMap(it) } ?: return null
        val result = LinkedHashMap<String, Any?>()
        result["payload"] = payload
        if (actionId != null) result["action_id"] = actionId
        result["from_local"] = fromLocal
        result["cold_start"] = true
        if (id != null) result["notification_id"] = id
        return result
    }
}

/** Builds and posts notifications from normalised NotificationManager payload maps. */
object NotificationManagerNotificationRenderer {
    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private const val MAX_IMAGE_BYTES = 5 * 1024 * 1024

    fun notificationManager(context: Context): NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun resolveSoundUri(context: Context, sound: String): Uri? {
        return when (sound) {
            "none", "silent" -> null
            "default", "" -> RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                ?: android.provider.Settings.System.DEFAULT_NOTIFICATION_URI
            else -> {
                val resId = context.resources.getIdentifier(sound, "raw", context.packageName)
                if (resId != 0) {
                    Uri.parse("android.resource://${context.packageName}/$resId")
                } else {
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                }
            }
        }
    }

    fun ensureChannel(
        context: Context,
        id: String,
        name: String,
        description: String?,
        importance: Int,
        sound: String = "default",
        vibration: Boolean = true,
        lights: Boolean = true,
        badge: Boolean = true,
        createOnlyIfMissing: Boolean = true
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = notificationManager(context)
        if (createOnlyIfMissing && manager.getNotificationChannel(id) != null) return

        val channel = NotificationChannel(id, name.ifBlank { id }, importance).apply {
            this.description = description
            setShowBadge(badge)
            enableLights(lights)
            enableVibration(vibration)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            if (sound == "none" || sound == "silent") {
                setSound(null, null)
            } else {
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                setSound(resolveSoundUri(context, sound), attrs)
            }
        }
        manager.createNotificationChannel(channel)
    }

    fun ensureDefaultChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val prefs = context.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE)
        val id = prefs.getString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL, null) ?: NotificationManagerPrefs.DEFAULT_CHANNEL_ID
        val name = prefs.getString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL_NAME, null) ?: "General notifications"
        val desc = prefs.getString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL_DESC, null) ?: "General notifications"
        ensureChannel(context, id, name, desc, NotificationManager.IMPORTANCE_DEFAULT)
    }

    fun importanceToInt(value: String): Int = when (value.lowercase()) {
        "min" -> NotificationManager.IMPORTANCE_MIN
        "low" -> NotificationManager.IMPORTANCE_LOW
        "high" -> NotificationManager.IMPORTANCE_HIGH
        else -> NotificationManager.IMPORTANCE_DEFAULT
    }

    fun importanceToString(value: Int): String = when (value) {
        NotificationManager.IMPORTANCE_MIN -> "min"
        NotificationManager.IMPORTANCE_LOW -> "low"
        NotificationManager.IMPORTANCE_HIGH -> "high"
        else -> "default"
    }

    private fun resolveSmallIcon(context: Context, payload: JSONObject?): Int {
        val prefs = context.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE)
        val candidates = listOfNotNull(
            payload?.optString("icon")?.takeIf { it.isNotBlank() },
            prefs.getString(NotificationManagerPrefs.KEY_DEFAULT_ICON, null)?.takeIf { it.isNotBlank() }
        )
        for (name in candidates) {
            val res = context.resources.getIdentifier(name, "drawable", context.packageName)
            if (res != 0) return res
            val mip = context.resources.getIdentifier(name, "mipmap", context.packageName)
            if (mip != 0) return mip
        }
        val appIcon = context.applicationInfo.icon
        return if (appIcon != 0) appIcon else android.R.drawable.ic_dialog_info
    }

    private fun launchIntent(context: Context): Intent {
        val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
        )
        return intent
    }

    private fun buildNotification(
        context: Context,
        payload: JSONObject,
        id: String,
        fromLocal: Boolean,
        image: Bitmap?
    ): Notification {
        val manager = notificationManager(context)
        val prefs = context.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE)
        val defaultChannel = prefs.getString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL, null)
            ?: NotificationManagerPrefs.DEFAULT_CHANNEL_ID
        var channelId = payload.optString("channel").takeIf { it.isNotBlank() } ?: defaultChannel
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(channelId) == null) {
            ensureDefaultChannel(context)
            channelId = defaultChannel
        }

        val payloadJson = payload.toString()
        val title = payload.optString("title").ifBlank { "Notification Manager" }
        val body = payload.optString("body")
        val requestCode = id.hashCode()

        val tapIntent = launchIntent(context).apply {
            action = "dev.notificationManager.NOTIFICATION_TAP_${id.hashCode()}"
            NotificationManagerPrefs.putPayloadExtras(this, payloadJson, id, "", fromLocal)
        }
        val contentIntent = PendingIntent.getActivity(
            context,
            requestCode,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val deleteIntent = Intent(context, NotificationManagerDeleteReceiver::class.java).apply {
            action = "dev.notificationManager.DELETE_${id.hashCode()}"
            putExtra("notification_manager_id", id)
            putExtra("notification_manager_from_local", fromLocal)
        }
        val deletePendingIntent = PendingIntent.getBroadcast(
            context,
            requestCode,
            deleteIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, channelId)
        } else {
            Notification.Builder(context)
        }

        builder
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(resolveSmallIcon(context, payload))
            .setContentIntent(contentIntent)
            .setDeleteIntent(deletePendingIntent)
            .setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setStyle(Notification.BigTextStyle().bigText(body))

        val color = prefs.getLong(NotificationManagerPrefs.KEY_COLOR, 0L)
        if (color != 0L && color != 0xFFFFFFFFL) {
            try {
                builder.setColor(Color.parseColor(String.format("#%08X", color.toInt())))
            } catch (_: Exception) {
                // Ignore malformed colour values.
            }
        }

        val priority = payload.optString("priority", "normal")
        val priorityInt = when (priority) {
            "high", "max" -> Notification.PRIORITY_HIGH
            "low" -> Notification.PRIORITY_LOW
            "min" -> Notification.PRIORITY_MIN
            else -> Notification.PRIORITY_DEFAULT
        }
        builder.setPriority(priorityInt)
        if (priority == "high" || priority == "max") {
            builder.setCategory(Notification.CATEGORY_MESSAGE)
        }

        // Pre-O notification sound/vibration; O+ is controlled by channels.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            val sound = payload.optString("sound", "default")
            var defaults = 0
            if (sound != "none" && sound != "silent") {
                defaults = defaults or Notification.DEFAULT_SOUND
                val soundUri = resolveSoundUri(context, sound)
                if (soundUri != null) builder.setSound(soundUri)
            }
            if (payload.optBoolean("vibration", true)) {
                defaults = defaults or Notification.DEFAULT_VIBRATE
                if (priority == "high" || priority == "max") {
                    builder.setVibrate(longArrayOf(0, 200, 100, 200))
                }
            }
            if (defaults != 0) builder.setDefaults(defaults)
        }

        val group = payload.optString("group").takeIf { it.isNotBlank() }
        if (group != null) {
            builder.setGroup(group)
            builder.setGroupSummary(false)
        }

        if (payload.has("badge") && !payload.isNull("badge")) {
            val badge = payload.optInt("badge", -1)
            if (badge > 0) builder.setNumber(badge)
        }

        // Action buttons (at most 3 are produced by the shared protocol parser).
        val actions = payload.optJSONArray("actions")
        if (actions != null) {
            for (i in 0 until minOf(actions.length(), 3)) {
                val actionObj = actions.optJSONObject(i) ?: continue
                val actionId = actionObj.optString("id").takeIf { it.isNotBlank() } ?: continue
                val actionTitle = actionObj.optString("title").takeIf { it.isNotBlank() } ?: continue
                val actionIntent = launchIntent(context).apply {
                    this.action = "dev.notificationManager.NOTIFICATION_TAP_${id.hashCode()}_$actionId"
                    NotificationManagerPrefs.putPayloadExtras(this, payloadJson, id, actionId, fromLocal)
                }
                val actionPending = PendingIntent.getActivity(
                    context,
                    requestCode * 31 + actionId.hashCode(),
                    actionIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val nativeAction = Notification.Action.Builder(
                    android.R.drawable.ic_dialog_info,
                    actionTitle,
                    actionPending
                ).build()
                builder.addAction(nativeAction)
            }
        }

        if (image != null) {
            builder.setLargeIcon(image)
            builder.setStyle(
                Notification.BigPictureStyle()
                    .bigPicture(image)
                    .bigLargeIcon(null as Bitmap?)
                    .setSummaryText(body)
            )
        }

        return builder.build()
    }

    private fun isSafeImageUrl(url: String?, allowInsecure: Boolean): Boolean {
        if (url.isNullOrBlank()) return false
        return try {
            val parsed = URL(url)
            val protocol = parsed.protocol.lowercase()
            val host = parsed.host
            !host.isNullOrBlank() && (protocol == "https" || (protocol == "http" && allowInsecure))
        } catch (_: Exception) {
            false
        }
    }

    private fun downloadBitmap(urlString: String): Bitmap? {
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(urlString).openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 10_000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "image/*")
            }
            val code = connection.responseCode
            if (code !in 200..299) return null
            if (connection.contentLength > MAX_IMAGE_BYTES) return null
            val bytes = connection.inputStream.use { input ->
                val out = ByteArrayOutputStream()
                val buffer = ByteArray(16 * 1024)
                var total = 0
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    total += read
                    if (total > MAX_IMAGE_BYTES) return null
                    out.write(buffer, 0, read)
                }
                out.toByteArray()
            }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Exception) {
            null
        } finally {
            connection?.disconnect()
        }
    }

    /**
     * Displays a notification. [payload] must be a normalised payload object.
     * Returns true when the request was accepted by NotificationManager.
     */
    fun show(context: Context, payload: JSONObject, fromLocal: Boolean): Boolean {
        val id = payload.optString("id").takeIf { it.isNotBlank() }
            ?: java.util.UUID.randomUUID().toString()
        val manager = notificationManager(context)
        return try {
            ensureDefaultChannel(context)
            val notification = buildNotification(context, payload, id, fromLocal, null)
            manager.notify(id.hashCode(), notification)

            // Enrich with the large image asynchronously; never block display
            // and never resurrect a notification dismissed in the meantime.
            val imageUrl = payload.optString("image").takeIf { it.isNotBlank() }
            if (imageUrl != null && isSafeImageUrl(imageUrl, NotificationManagerPrefs.allowInsecureUrls(context))) {
                executor.execute {
                    val bitmap = downloadBitmap(imageUrl) ?: return@execute
                    mainHandler.post {
                        val stillShown = try {
                            manager.activeNotifications.any { it.id == id.hashCode() }
                        } catch (_: Exception) {
                            true
                        }
                        if (stillShown) {
                            try {
                                val withImage = buildNotification(context, payload, id, fromLocal, bitmap)
                                manager.notify(id.hashCode(), withImage)
                            } catch (_: Exception) {
                                // Image enrichment is best effort.
                            }
                        }
                    }
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }
}
