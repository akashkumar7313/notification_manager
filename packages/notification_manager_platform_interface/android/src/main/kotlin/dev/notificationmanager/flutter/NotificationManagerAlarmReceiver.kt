package dev.notificationmanager.flutter

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Fires scheduled local notifications. The payload JSON and notification id are
 * delivered as intent extras by AlarmManager / BootReceiver.
 */
class NotificationManagerAlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val payloadJson = intent.getStringExtra("notification_manager_payload") ?: return
        val id = intent.getStringExtra("notification_manager_id") ?: return
        val fromLocal = intent.getBooleanExtra("notification_manager_from_local", true)
        val payload = NotificationManagerPrefs.parsePayload(payloadJson) ?: return
        if (payload.optString("id").isBlank()) {
            payload.put("id", id)
        }

        val appContext = context.applicationContext
        NotificationManagerNotificationRenderer.show(appContext, payload, fromLocal)

        // Remove the pending record now that it fired.
        appContext.getSharedPreferences(NotificationManagerPrefs.NAME, Context.MODE_PRIVATE).edit()
            .remove("${NotificationManagerPrefs.PENDING_PREFIX}$id")
            .remove("${NotificationManagerPrefs.PENDING_PREFIX}$id${NotificationManagerPrefs.PENDING_AT_SUFFIX}")
            .apply()
    }
}
