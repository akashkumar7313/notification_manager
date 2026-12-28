package dev.notificationmanager.flutter

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder

/**
 * Foreground media-playback service for NotificationManager audio notifications.
 *
 * The MediaPlayer and MediaSession live in the application-scoped
 * [NotificationManagerAudioController]; this service only keeps the process alive with a
 * media-style foreground notification while audio is active.
 */
class NotificationManagerMediaService : Service() {

    companion object {
        const val ACTION_START = "dev.notificationManager.audio.ACTION_START"
        const val ACTION_TOGGLE = "dev.notificationManager.audio.ACTION_TOGGLE"
        const val ACTION_STOP = "dev.notificationManager.audio.ACTION_STOP"

        @Volatile
        private var running = false

        fun start(context: Context) {
            val app = context.applicationContext
            val intent = Intent(app, NotificationManagerMediaService::class.java).setAction(ACTION_START)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    app.startForegroundService(intent)
                } else {
                    app.startService(intent)
                }
            } catch (_: Exception) {
                // Foreground service start can be refused from the background;
                // audio still plays while the process is alive.
            }
        }

        /** Refreshes the foreground notification if the service is running. */
        fun update(context: Context) {
            if (!running) return
            val app = context.applicationContext
            try {
                val controller = NotificationManagerAudioController.get(app)
                val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                manager.notify(
                    NotificationManagerAudioController.FOREGROUND_NOTIFICATION_ID,
                    controller.buildForegroundNotification()
                )
            } catch (_: Exception) {
            }
        }

        fun stop(context: Context) {
            val app = context.applicationContext
            if (!running) return
            try {
                app.stopService(Intent(app, NotificationManagerMediaService::class.java))
            } catch (_: Exception) {
                running = false
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> startForegroundInternal()
            ACTION_TOGGLE -> {
                try {
                    NotificationManagerAudioController.get(applicationContext).toggleFromNotification()
                } catch (_: Exception) {
                }
            }
            ACTION_STOP -> {
                NotificationManagerAudioController.get(applicationContext).stop()
                stopSelf()
            }
            else -> {
                if (running) startForegroundInternal()
            }
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        running = false
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    private fun startForegroundInternal() {
        running = true
        val controller = NotificationManagerAudioController.get(applicationContext)
        val notification = controller.buildForegroundNotification()
        startForeground(NotificationManagerAudioController.FOREGROUND_NOTIFICATION_ID, notification)
    }
}
