import 'dart:async';

import 'package:notification_manager_protocol/notification_manager_protocol.dart';

/// Called for every NotificationManager event. Exceptions thrown by callbacks are swallowed
/// so a faulty logger can never break notification handling.
typedef NotificationManagerEventCallback =
    void Function(NotificationManagerEvent event);

/// Central event bus. Events are exposed as a broadcast stream, forwarded to
/// the optional [onEvent] callback and kept in a small in-memory ring buffer
/// ([recent]) for debugging screens.
class NotificationManagerEventBus {
  NotificationManagerEventBus({this.onEvent, this.historySize = 50})
    : assert(historySize > 0, 'historySize must be positive');

  final NotificationManagerEventCallback? onEvent;
  final int historySize;

  final StreamController<NotificationManagerEvent> _controller =
      StreamController<NotificationManagerEvent>.broadcast();
  final List<NotificationManagerEvent> _recent = <NotificationManagerEvent>[];
  bool _disposed = false;

  Stream<NotificationManagerEvent> get stream => _controller.stream;

  /// Most recent events, oldest first.
  List<NotificationManagerEvent> get recent =>
      List<NotificationManagerEvent>.unmodifiable(_recent);

  void emit(NotificationManagerEvent event) {
    if (_disposed) return;
    _recent.add(event);
    while (_recent.length > historySize) {
      _recent.removeAt(0);
    }
    if (_controller.hasListener) {
      _controller.add(event);
    }
    try {
      onEvent?.call(event);
    } catch (_) {
      // Never let a consumer callback break SDK internals.
    }
  }

  /// Emits an event with a generated id and UTC timestamp. Attribute values are
  /// flattened to primitives (`String`, `num`, `bool`); `null` entries are
  /// dropped. Callers must not pass sensitive data (tokens, message bodies,
  /// full deep links with query parameters, personal data).
  NotificationManagerEvent emitNamed(
    String name, {
    String? notificationId,
    Map<String, Object?> attributes = const <String, Object?>{},
    String source = 'sdk',
    DateTime? timestamp,
  }) {
    final sanitized = <String, Object?>{};
    attributes.forEach((String key, Object? value) {
      if (value == null) return;
      if (value is String || value is num || value is bool) {
        sanitized[key] = value;
      } else {
        sanitized[key] = value.toString();
      }
    });
    final event = NotificationManagerEvent.create(
      name: name,
      notificationId: notificationId,
      attributes: sanitized,
      source: source,
      timestamp: timestamp,
    );
    emit(event);
    return event;
  }

  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    await _controller.close();
  }
}
