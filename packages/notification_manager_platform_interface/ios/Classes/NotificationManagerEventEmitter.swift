import Flutter
import Foundation

/// Thread-safe bridge between native NotificationManager components and the Flutter
/// event channel. Events emitted before Dart attaches a listener are buffered
/// (bounded) and flushed on listen; all sink calls happen on the main thread.
final class NotificationManagerEventEmitter {
    static let shared = NotificationManagerEventEmitter()

    private let lock = NSLock()
    private var sink: FlutterEventSink?
    private var pending: [[String: Any]] = []
    private let maxPending = 64

    private init() {}

    func attach(sink: FlutterEventSink?) {
        lock.lock()
        self.sink = sink
        let queued = pending
        pending.removeAll()
        lock.unlock()

        guard let sink = sink, !queued.isEmpty else { return }
        DispatchQueue.main.async {
            for event in queued {
                sink(event)
            }
        }
    }

    func detach() {
        lock.lock()
        sink = nil
        lock.unlock()
    }

    var hasSink: Bool {
        lock.lock()
        let value = sink != nil
        lock.unlock()
        return value
    }

    func emit(_ event: [String: Any]) {
        lock.lock()
        let currentSink = sink
        if currentSink == nil {
            if pending.count >= maxPending {
                pending.removeFirst()
            }
            pending.append(event)
        }
        lock.unlock()

        guard let sink = currentSink else { return }
        if Thread.isMainThread {
            sink(event)
        } else {
            DispatchQueue.main.async {
                sink(event)
            }
        }
    }
}
