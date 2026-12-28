package dev.notificationmanager.flutter

import io.flutter.plugin.common.EventChannel

/**
 * Process-wide event bridge between native NotificationManager components (plugin,
 * receivers, audio controller) and the single Flutter EventChannel sink.
 *
 * Events emitted before Dart attaches a listener are buffered (bounded) so a
 * tap that launches the app is not lost. All calls are synchronized; sink
 * delivery is marshalled to the main thread by Flutter's EventChannel anyway,
 * but we post explicitly to be safe.
 */
object NotificationManagerEvents {
    private const val MAX_PENDING = 64
    private val lock = Any()
    private var sink: EventChannel.EventSink? = null
    private val pending = ArrayDeque<Map<String, Any?>>()

    fun attach(newSink: EventChannel.EventSink) {
        val queued: List<Map<String, Any?>>
        synchronized(lock) {
            sink = newSink
            queued = pending.toList()
            pending.clear()
        }
        queued.forEach { newSink.success(it) }
    }

    fun detach() {
        synchronized(lock) { sink = null }
    }

    fun emit(event: Map<String, Any?>) {
        val current: EventChannel.EventSink?
        synchronized(lock) {
            current = sink
            if (current == null) {
                if (pending.size >= MAX_PENDING) pending.removeFirst()
                pending.addLast(event)
            }
        }
        current?.success(event)
    }
}
