package dev.notificationmanager.flutter

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.embedding.engine.plugins.activity.ActivityAware
import io.flutter.embedding.engine.plugins.activity.ActivityPluginBinding
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.PluginRegistry
import org.json.JSONObject

/**
 * Android native engine for NotificationManager.
 *
 * Handles all method calls from the Dart SDK on `dev.notificationmanager/sdk` and emits
 * native events on `dev.notificationmanager/events`. Payloads arrive already normalised by
 * `notification_manager_protocol`; this plugin reads fields, re-checks URL schemes before
 * downloading images, and stores payload JSON for tap/action echo.
 */
class NotificationManagerPlugin :
    FlutterPlugin,
    ActivityAware,
    MethodChannel.MethodCallHandler,
    EventChannel.StreamHandler,
    PluginRegistry.NewIntentListener,
    PluginRegistry.RequestPermissionsResultListener {

    companion object {
        private const val METHOD_CHANNEL = "dev.notificationmanager/sdk"
        private const val EVENT_CHANNEL = "dev.notificationmanager/events"
        private const val PERMISSION_REQUEST_CODE = 0x4E58
    }

    private lateinit var context: Context
    private lateinit var methodChannel: MethodChannel
    private lateinit var eventChannel: EventChannel

    private var activityBinding: ActivityPluginBinding? = null
    private var pendingPermissionResult: MethodChannel.Result? = null

    private val notificationManager: NotificationManager by lazy {
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    }

    private val alarmManager: AlarmManager by lazy {
        context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    }

    private val prefs: SharedPreferences by lazy {
        context.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE)
    }

    // ---- engine lifecycle ---------------------------------------------------

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        val messenger: BinaryMessenger = binding.binaryMessenger
        methodChannel = MethodChannel(messenger, METHOD_CHANNEL)
        eventChannel = EventChannel(messenger, EVENT_CHANNEL)
        methodChannel.setMethodCallHandler(this)
        eventChannel.setStreamHandler(this)
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methodChannel.setMethodCallHandler(null)
        eventChannel.setStreamHandler(null)
        NotificationManagerEvents.detach()
    }

    override fun onAttachedToActivity(binding: ActivityPluginBinding) {
        activityBinding = binding
        binding.addOnNewIntentListener(this)
        binding.addRequestPermissionsResultListener(this)
        // A cold start from a notification tap: the launch intent carries our
        // payload extras. Persist them so getInitialNotification() returns the
        // tap once Dart configure() runs.
        handleLaunchIntent(binding.activity?.intent, coldStart = true)
    }

    override fun onDetachedFromActivityForConfigChanges() {
        detachActivity()
    }

    override fun onReattachedToActivityForConfigChanges(binding: ActivityPluginBinding) {
        onAttachedToActivity(binding)
    }

    override fun onDetachedFromActivity() {
        detachActivity()
    }

    private fun detachActivity() {
        activityBinding?.let { binding ->
            binding.removeOnNewIntentListener(this)
            binding.removeRequestPermissionsResultListener(this)
        }
        activityBinding = null
        pendingPermissionResult?.let {
            it.success("denied")
            pendingPermissionResult = null
        }
    }

    override fun onNewIntent(intent: Intent): Boolean {
        handleLaunchIntent(intent, coldStart = false)
        return false
    }

    private fun handleLaunchIntent(intent: Intent?, coldStart: Boolean) {
        if (intent == null) return
        val payloadJson = intent.getStringExtra("notification_manager_payload") ?: return
        val id = intent.getStringExtra("notification_manager_id") ?: ""
        val actionId = intent.getStringExtra("notification_manager_action_id")?.takeIf { it.isNotEmpty() }
        val fromLocal = intent.getBooleanExtra("notification_manager_from_local", false)

        // Consume the extras so a configuration change or activity reuse does
        // not process the same tap twice.
        intent.removeExtra("notification_manager_payload")
        intent.removeExtra("notification_manager_id")
        intent.removeExtra("notification_manager_action_id")
        intent.removeExtra("notification_manager_from_local")

        if (coldStart) {
            NotificationManagerPrefs.saveInitialTap(context, payloadJson, id, actionId, fromLocal)
        } else {
            val payload = NotificationManagerPrefs.parsePayload(payloadJson)?.let { NotificationManagerPrefs.jsonToMap(it) }
            if (payload == null) return
            val event = LinkedHashMap<String, Any?>()
            event["type"] = "notification_tap"
            event["payload"] = payload
            event["notification_id"] = id.ifEmpty { payload["id"] as? String ?: "" }
            event["from_local"] = fromLocal
            event["cold_start"] = false
            if (actionId != null) event["action_id"] = actionId
            NotificationManagerEvents.emit(event)
        }
    }

    // ---- EventChannel -------------------------------------------------------

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        NotificationManagerEvents.attach(events)
    }

    override fun onCancel(arguments: Any?) {
        NotificationManagerEvents.detach()
    }

    // ---- permissions --------------------------------------------------------

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ): Boolean {
        if (requestCode != PERMISSION_REQUEST_CODE) return false
        val result = pendingPermissionResult ?: return true
        pendingPermissionResult = null
        val status = if (grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED &&
            notificationsEnabled()
        ) {
            "granted"
        } else {
            "denied"
        }
        result.success(status)
        return true
    }

    private fun notificationsEnabled(): Boolean {
        return try {
            notificationManager.areNotificationsEnabled()
        } catch (_: Exception) {
            true
        }
    }

    private fun permissionStatus(): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            return if (granted && notificationsEnabled()) "granted" else "denied"
        }
        return if (notificationsEnabled()) "granted" else "denied"
    }

    private fun handleRequestPermission(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            result.success(permissionStatus())
            return
        }
        if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            result.success(permissionStatus())
            return
        }
        val activity: Activity? = activityBinding?.activity
        if (activity == null) {
            result.success("denied")
            return
        }
        // Complete any stale request before replacing it.
        pendingPermissionResult?.success("denied")
        pendingPermissionResult = result
        try {
            activity.requestPermissions(
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                PERMISSION_REQUEST_CODE
            )
        } catch (e: Exception) {
            pendingPermissionResult = null
            result.error("permission_request_failed", e.message, null)
        }
    }

    private fun handleOpenNotificationSettings(result: MethodChannel.Result) {
        val intent = Intent("android.settings.APP_NOTIFICATION_SETTINGS").apply {
            putExtra("android.provider.extra.APP_PACKAGE", context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            // Fall back to the app details settings screen.
            try {
                context.startActivity(
                    Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.parse("package:${context.packageName}")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
            }
        }
        result.success(null)
    }

    // ---- method dispatch ----------------------------------------------------

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "initialize" -> handleInitialize(call, result)
            "requestPermission" -> handleRequestPermission(result)
            "getPermissionStatus" -> result.success(permissionStatus())
            "openNotificationSettings" -> handleOpenNotificationSettings(result)
            "showLocalNotification" -> handleShowLocalNotification(call, result)
            "scheduleLocalNotification" -> handleScheduleLocalNotification(call, result)
            "cancelLocalNotification" -> handleCancelLocalNotification(call, result)
            "cancelAllLocalNotifications" -> handleCancelAllLocalNotifications(result)
            "getPendingLocalNotifications" -> handleGetPendingLocalNotifications(result)
            "createNotificationChannel" -> handleCreateNotificationChannel(call, result)
            "deleteNotificationChannel" -> handleDeleteNotificationChannel(call, result)
            "getNotificationChannels" -> handleGetNotificationChannels(result)
            "setBadgeCount" -> handleSetBadgeCount(call, result)
            "getBadgeCount" -> result.success(prefs.getInt(NotificationManagerPrefs.KEY_BADGE, 0))
            "getInitialNotification" -> result.success(NotificationManagerPrefs.consumeInitialTap(context))
            "audioPlay" -> handleAudioPlay(call, result)
            "audioPause" -> result.success(NotificationManagerAudioController.get(context).apply { pause() }.stateMap)
            "audioResume" -> result.success(NotificationManagerAudioController.get(context).apply { resume() }.stateMap)
            "audioStop" -> result.success(NotificationManagerAudioController.get(context).apply { stop() }.stateMap)
            "audioSeek" -> handleAudioSeek(call, result)
            "audioGetState" -> result.success(NotificationManagerAudioController.get(context).stateMap)
            else -> result.notImplemented()
        }
    }

    private fun handleInitialize(call: MethodCall, result: MethodChannel.Result) {
        val config = call.arguments as? Map<*, *> ?: run {
            result.error("invalid_arg", "config must be a map", null)
            return
        }
        val defaultChannelId = config["defaultChannelId"] as? String ?: NotificationManagerPrefs.DEFAULT_CHANNEL_ID
        val defaultChannelName = config["defaultChannelName"] as? String ?: "General notifications"
        val defaultChannelDesc = config["defaultChannelDescription"] as? String ?: "General notifications"
        val defaultIcon = config["defaultIcon"] as? String ?: "ic_notification"
        val dedupMs = (config["dedupWindowMs"] as? Number)?.toLong() ?: NotificationManagerPrefs.DEFAULT_DEDUP_WINDOW_MS
        val allowInsecure = config["allowInsecureUrls"] as? Boolean ?: false
        val color = (config["notificationColor"] as? Number)?.toLong() ?: 0L

        prefs.edit()
            .putString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL, defaultChannelId)
            .putString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL_NAME, defaultChannelName)
            .putString(NotificationManagerPrefs.KEY_DEFAULT_CHANNEL_DESC, defaultChannelDesc)
            .putString(NotificationManagerPrefs.KEY_DEFAULT_ICON, defaultIcon)
            .putLong(NotificationManagerPrefs.KEY_DEDUP_WINDOW_MS, dedupMs.coerceAtLeast(0L))
            .putBoolean(NotificationManagerPrefs.KEY_ALLOW_INSECURE, allowInsecure)
            .putLong(NotificationManagerPrefs.KEY_COLOR, color)
            .apply()

        NotificationManagerNotificationRenderer.ensureChannel(
            context,
            defaultChannelId,
            defaultChannelName,
            defaultChannelDesc,
            NotificationManager.IMPORTANCE_DEFAULT,
            createOnlyIfMissing = true
        )
        val channels = config["channels"] as? List<*> ?: emptyList<Any?>()
        for (entry in channels) {
            val ch = entry as? Map<*, *> ?: continue
            val id = ch["id"] as? String ?: continue
            NotificationManagerNotificationRenderer.ensureChannel(
                context,
                id,
                ch["name"] as? String ?: id,
                ch["description"] as? String,
                NotificationManagerNotificationRenderer.importanceToInt(ch["importance"] as? String ?: "default"),
                ch["sound"] as? String ?: "default",
                ch["vibration"] as? Boolean ?: true,
                ch["lights"] as? Boolean ?: true,
                ch["badge"] as? Boolean ?: true,
                createOnlyIfMissing = false
            )
        }
        result.success(null)
    }

    private fun handleShowLocalNotification(call: MethodCall, result: MethodChannel.Result) {
        val request = call.arguments as? Map<*, *> ?: run {
            result.error("invalid_arg", "request must be a map", null)
            return
        }
        @Suppress("UNCHECKED_CAST")
        val payloadMap = request["payload"] as? Map<*, *> ?: run {
            result.error("invalid_arg", "payload is required", null)
            return
        }
        if (!notificationsEnabled() || permissionStatus() != "granted") {
            result.success(
                hashMapOf(
                    "displayed" to false,
                    "deduped" to false,
                    "error" to "permission_denied"
                )
            )
            return
        }
        val id = (payloadMap["id"] as? String)?.takeIf { it.isNotBlank() }
            ?: java.util.UUID.randomUUID().toString()
        val dedupKey = "${NotificationManagerPrefs.DEDUP_PREFIX}$id"
        val window = (prefs.getLong(NotificationManagerPrefs.KEY_DEDUP_WINDOW_MS, NotificationManagerPrefs.DEFAULT_DEDUP_WINDOW_MS))
            .coerceAtLeast(0L)
        val now = System.currentTimeMillis()
        val lastShown = prefs.getLong(dedupKey, 0L)
        if (window > 0L && lastShown > 0L && now - lastShown in 0 until window) {
            result.success(hashMapOf("displayed" to false, "deduped" to true))
            return
        }

        val payload = NotificationManagerPrefs.mapToJsonObject(payloadMap)
        if (!payload.has("id") || payload.optString("id").isBlank()) {
            payload.put("id", id)
        }
        val displayed = NotificationManagerNotificationRenderer.show(context, payload, fromLocal = true)
        if (displayed) {
            prefs.edit().putLong(dedupKey, now).apply()
            result.success(
                hashMapOf(
                    "displayed" to true,
                    "deduped" to false,
                    "notification_id" to id
                )
            )
        } else {
            result.success(
                hashMapOf(
                    "displayed" to false,
                    "deduped" to false,
                    "error" to "show_failed"
                )
            )
        }
    }

    private fun handleScheduleLocalNotification(call: MethodCall, result: MethodChannel.Result) {
        val request = call.arguments as? Map<*, *> ?: run {
            result.error("invalid_arg", "request must be a map", null)
            return
        }
        val payloadMap = request["payload"] as? Map<*, *> ?: run {
            result.error("invalid_arg", "payload is required", null)
            return
        }
        val scheduledAtMs = (request["scheduled_at_ms"] as? Number)?.toLong() ?: 0L
        val payload = NotificationManagerPrefs.mapToJsonObject(payloadMap)
        val id = payload.optString("id").takeIf { it.isNotBlank() }
            ?: java.util.UUID.randomUUID().toString()
        if (payload.optString("id").isBlank()) payload.put("id", id)

        try {
            if (scheduledAtMs <= System.currentTimeMillis()) {
                if (!NotificationManagerNotificationRenderer.show(context, payload, fromLocal = true)) {
                    result.error("schedule_failed", "Unable to display notification", null)
                    return
                }
                result.success(null)
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationManagerNotificationRenderer.ensureDefaultChannel(context)
            }
            val payloadJson = payload.toString()
            val alarmIntent = Intent(context, NotificationManagerAlarmReceiver::class.java).apply {
                action = "dev.notificationManager.ALARM_$id"
                putExtra("notification_manager_payload", payloadJson)
                putExtra("notification_manager_id", id)
                putExtra("notification_manager_from_local", true)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                id.hashCode(),
                alarmIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            savePendingNotification(id, payloadJson, scheduledAtMs)
            scheduleAlarm(scheduledAtMs, pendingIntent)
            result.success(null)
        } catch (e: Exception) {
            result.error("schedule_failed", e.message, null)
        }
    }

    private fun scheduleAlarm(scheduledAtMs: Long, pendingIntent: PendingIntent) {
        val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            alarmManager.canScheduleExactAlarms()
        try {
            if (canExact) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    scheduledAtMs,
                    pendingIntent
                )
            } else {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    scheduledAtMs,
                    pendingIntent
                )
            }
        } catch (_: SecurityException) {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, scheduledAtMs, pendingIntent)
        }
    }

    private fun handleCancelLocalNotification(call: MethodCall, result: MethodChannel.Result) {
        val id = when (val args = call.arguments) {
            is Map<*, *> -> args["id"] as? String
            is String -> args
            else -> null
        } ?: run {
            result.error("invalid_arg", "id is required", null)
            return
        }
        notificationManager.cancel(id.hashCode())
        cancelAlarm(id)
        removePendingNotification(id)
        result.success(null)
    }

    private fun handleCancelAllLocalNotifications(result: MethodChannel.Result) {
        try {
            for (notification in notificationManager.activeNotifications) {
                if (notification.id != NotificationManagerAudioController.FOREGROUND_NOTIFICATION_ID) {
                    notificationManager.cancel(notification.id)
                }
            }
        } catch (_: Exception) {
            notificationManager.cancelAll()
        }
        for ((key, _) in prefs.all.toMap()) {
            if (!key.startsWith(NotificationManagerPrefs.PENDING_PREFIX)) continue
            val id = key.removePrefix(NotificationManagerPrefs.PENDING_PREFIX)
                .removeSuffix(NotificationManagerPrefs.PENDING_AT_SUFFIX)
            if (id.isNotEmpty()) cancelAlarm(id)
        }
        clearPendingNotifications()
        result.success(null)
    }

    private fun handleGetPendingLocalNotifications(result: MethodChannel.Result) {
        val pending = mutableListOf<Map<String, Any?>>()
        for ((key, value) in prefs.all.toMap()) {
            if (!key.startsWith(NotificationManagerPrefs.PENDING_PREFIX) || key.endsWith(NotificationManagerPrefs.PENDING_AT_SUFFIX)) {
                continue
            }
            val id = key.removePrefix(NotificationManagerPrefs.PENDING_PREFIX)
            val payloadJson = value as? String ?: continue
            val payloadObj = NotificationManagerPrefs.parsePayload(payloadJson) ?: continue
            val payloadMap = NotificationManagerPrefs.jsonToMap(payloadObj) ?: continue
            val scheduledAtMs = prefs.getLong("${NotificationManagerPrefs.PENDING_PREFIX}$id${NotificationManagerPrefs.PENDING_AT_SUFFIX}", 0L)
            pending.add(
                hashMapOf(
                    "payload" to payloadMap,
                    "scheduled_at_ms" to scheduledAtMs
                )
            )
        }
        result.success(pending)
    }

    private fun handleCreateNotificationChannel(call: MethodCall, result: MethodChannel.Result) {
        val channel = call.arguments as? Map<*, *> ?: run {
            result.error("invalid_arg", "channel must be a map", null)
            return
        }
        val id = channel["id"] as? String ?: run {
            result.error("invalid_arg", "channel id is required", null)
            return
        }
        NotificationManagerNotificationRenderer.ensureChannel(
            context,
            id,
            channel["name"] as? String ?: id,
            channel["description"] as? String,
            NotificationManagerNotificationRenderer.importanceToInt(channel["importance"] as? String ?: "default"),
            channel["sound"] as? String ?: "default",
            channel["vibration"] as? Boolean ?: true,
            channel["lights"] as? Boolean ?: true,
            channel["badge"] as? Boolean ?: true,
            createOnlyIfMissing = false
        )
        result.success(null)
    }

    private fun handleDeleteNotificationChannel(call: MethodCall, result: MethodChannel.Result) {
        val id = when (val args = call.arguments) {
            is Map<*, *> -> args["id"] as? String
            is String -> args
            else -> null
        } ?: run {
            result.error("invalid_arg", "id is required", null)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            notificationManager.deleteNotificationChannel(id)
        }
        result.success(null)
    }

    private fun handleGetNotificationChannels(result: MethodChannel.Result) {
        val channels = mutableListOf<Map<String, Any?>>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            for (ch in notificationManager.notificationChannels) {
                if (ch.id == "notification_manager_audio") continue
                channels.add(
                    hashMapOf(
                        "id" to ch.id,
                        "name" to (ch.name?.toString() ?: ch.id),
                        "description" to ch.description,
                        "importance" to NotificationManagerNotificationRenderer.importanceToString(ch.importance),
                        "sound" to (ch.sound?.toString() ?: "default"),
                        "vibration" to ch.shouldVibrate(),
                        "lights" to ch.shouldShowLights(),
                        "badge" to ch.canShowBadge()
                    )
                )
            }
        }
        result.success(channels)
    }

    private fun handleSetBadgeCount(call: MethodCall, result: MethodChannel.Result) {
        val count = (call.arguments as? Map<*, *>)?.get("count") as? Number ?: 0
        prefs.edit().putInt(NotificationManagerPrefs.KEY_BADGE, count.toInt().coerceAtLeast(0)).apply()
        result.success(null)
    }

    // ---- audio --------------------------------------------------------------

    private fun handleAudioPlay(call: MethodCall, result: MethodChannel.Result) {
        val request = call.arguments as? Map<*, *> ?: run {
            result.error("invalid_arg", "request must be a map", null)
            return
        }
        val controller = NotificationManagerAudioController.get(context)
        controller.play(request)
        result.success(controller.stateMap)
    }

    private fun handleAudioSeek(call: MethodCall, result: MethodChannel.Result) {
        val position = (call.arguments as? Map<*, *>)?.get("position_ms") as? Number ?: 0
        val controller = NotificationManagerAudioController.get(context)
        controller.seek(position.toInt())
        result.success(controller.stateMap)
    }

    // ---- pending helpers ----------------------------------------------------

    private fun savePendingNotification(id: String, payloadJson: String, scheduledAtMs: Long) {
        prefs.edit()
            .putString("${NotificationManagerPrefs.PENDING_PREFIX}$id", payloadJson)
            .putLong("${NotificationManagerPrefs.PENDING_PREFIX}$id${NotificationManagerPrefs.PENDING_AT_SUFFIX}", scheduledAtMs)
            .apply()
    }

    private fun removePendingNotification(id: String) {
        prefs.edit()
            .remove("${NotificationManagerPrefs.PENDING_PREFIX}$id")
            .remove("${NotificationManagerPrefs.PENDING_PREFIX}$id${NotificationManagerPrefs.PENDING_AT_SUFFIX}")
            .apply()
    }

    private fun clearPendingNotifications() {
        val editor = prefs.edit()
        for (key in prefs.all.keys) {
            if (key.startsWith(NotificationManagerPrefs.PENDING_PREFIX)) editor.remove(key)
        }
        editor.apply()
    }

    private fun cancelAlarm(id: String) {
        val alarmIntent = Intent(context, NotificationManagerAlarmReceiver::class.java).apply {
            action = "dev.notificationManager.ALARM_$id"
        }
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            id.hashCode(),
            alarmIntent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        ) ?: return
        alarmManager.cancel(pendingIntent)
        pendingIntent.cancel()
    }
}
