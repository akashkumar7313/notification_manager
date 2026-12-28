package dev.notificationmanager.flutter

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Receives BOOT_COMPLETED and reschedules pending scheduled notifications whose
 * delivery time is still in the future. Past-due notifications are dropped
 * (they are not fired on boot to avoid surprising bursts of stale alerts).
 */
class NotificationManagerBootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != "android.intent.action.QUICKBOOT_POWERON"
        ) {
            return
        }

        val appContext = context.applicationContext
        val sharedPrefs = appContext.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE)
        val alarmManager = appContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val now = System.currentTimeMillis()

        for ((key, value) in sharedPrefs.all.toMap()) {
            if (!key.startsWith(NotificationManagerPrefs.PENDING_PREFIX) ||
                !key.endsWith(NotificationManagerPrefs.PENDING_AT_SUFFIX)
            ) {
                continue
            }
            val id = key.removePrefix(NotificationManagerPrefs.PENDING_PREFIX)
                .removeSuffix(NotificationManagerPrefs.PENDING_AT_SUFFIX)
            val scheduledAtMs = (value as? Number)?.toLong() ?: continue
            val payloadKey = "${NotificationManagerPrefs.PENDING_PREFIX}$id"
            val payloadJson = sharedPrefs.getString(payloadKey, null)

            if (scheduledAtMs <= now || payloadJson == null) {
                sharedPrefs.edit().remove(payloadKey).remove(key).apply()
                continue
            }

            val alarmIntent = Intent(appContext, NotificationManagerAlarmReceiver::class.java).apply {
                action = "dev.notificationManager.ALARM_$id"
                putExtra("notification_manager_payload", payloadJson)
                putExtra("notification_manager_id", id)
                putExtra("notification_manager_from_local", true)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                appContext,
                id.hashCode(),
                alarmIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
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
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    scheduledAtMs,
                    pendingIntent
                )
            }
        }
    }
}
