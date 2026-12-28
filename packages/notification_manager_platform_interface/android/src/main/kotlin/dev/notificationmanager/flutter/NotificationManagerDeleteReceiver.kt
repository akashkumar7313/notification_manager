package dev.notificationmanager.flutter

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles notification dismissal (deleteIntent) and emits a
 * `notification_dismissed` event to the Dart SDK.
 */
class NotificationManagerDeleteReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("notification_manager_id") ?: return
        val fromLocal = intent.getBooleanExtra("notification_manager_from_local", false)

        NotificationManagerEvents.emit(
            hashMapOf(
                "type" to "notification_dismissed",
                "notification_id" to id,
                "from_local" to fromLocal
            )
        )
    }
}
