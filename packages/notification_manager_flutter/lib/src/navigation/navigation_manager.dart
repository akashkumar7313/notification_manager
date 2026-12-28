import 'dart:async';

import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../config.dart';
import '../events.dart';
import 'navigation_adapter.dart';

class _QueueEntry {
  _QueueEntry({
    required this.target,
    required this.enqueuedAt,
    this.notificationId,
    this.actionId,
  });

  final NotifyNavigation target;
  final DateTime enqueuedAt;
  final String? notificationId;
  final String? actionId;
  bool queuedEventEmitted = false;
}

/// Central navigation dispatcher: adapter registry, readiness handling, FIFO
/// queue, fallback route and navigation events.
///
/// Dispatch never throws and always ends in either `navigation_completed` or
/// `navigation_failed` (after emitting `navigation_queued` if the target had to
/// wait for an adapter).
class NotificationManagerNavigationManager {
  NotificationManagerNavigationManager({
    required this._config,
    required this._events,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  final NotificationManagerNavigationConfig _config;
  final NotificationManagerEventBus _events;
  final DateTime Function() _clock;

  final List<NotificationManagerNavigationAdapter> _adapters =
      <NotificationManagerNavigationAdapter>[];
  final Map<NotificationManagerNavigationAdapter, StreamSubscription<bool>>
  _readinessSubs =
      <NotificationManagerNavigationAdapter, StreamSubscription<bool>>{};
  final List<_QueueEntry> _pending = <_QueueEntry>[];

  bool _draining = false;
  bool _disposed = false;

  /// Registered adapters, in call order.
  List<NotificationManagerNavigationAdapter> get adapters =>
      List<NotificationManagerNavigationAdapter>.unmodifiable(_adapters);

  /// Targets waiting for a ready adapter.
  int get pendingCount => _pending.length;

  /// Registers [adapter]. Registration order is significant: earlier adapters
  /// get the first chance to handle a target.
  void addAdapter(NotificationManagerNavigationAdapter adapter) {
    if (_disposed || _adapters.contains(adapter)) return;
    _adapters.add(adapter);
    _readinessSubs[adapter] = adapter.onReadinessChanged.listen(
      (bool ready) {
        if (ready) unawaited(_drain());
      },
      onError: (Object _) {
        // A faulty readiness stream must not break navigation.
      },
    );
    unawaited(_drain());
  }

  /// Removes [adapter] and stops listening to its readiness stream.
  void removeAdapter(NotificationManagerNavigationAdapter adapter) {
    if (!_adapters.remove(adapter)) return;
    unawaited(_readinessSubs.remove(adapter)?.cancel());
  }

  /// Dispatches [target] to the registered adapters. Never throws.
  Future<void> dispatch(
    NotifyNavigation target, {
    String? notificationId,
    String? actionId,
  }) async {
    if (_disposed) return;
    if (target.isEmpty) {
      _events.emitNamed(
        NotificationManagerEventNames.navigationFailed,
        notificationId: notificationId,
        attributes: <String, Object?>{
          ..._targetAttributes(target),
          'reason': 'empty_target',
          'action_id': ?actionId,
        },
      );
      return;
    }

    final _QueueEntry entry = _QueueEntry(
      target: target,
      enqueuedAt: _clock(),
      notificationId: notificationId,
      actionId: actionId,
    );
    _pending.add(entry);
    while (_pending.length > _config.maxPending) {
      _pending.removeAt(0);
    }
    await _drain();
    // The entry is still waiting: either nothing is ready yet or another drain
    // is already running. At most one `navigation_queued` event per entry.
    if (!_disposed && !entry.queuedEventEmitted && _pending.contains(entry)) {
      entry.queuedEventEmitted = true;
      _events.emitNamed(
        NotificationManagerEventNames.navigationQueued,
        notificationId: entry.notificationId,
        attributes: <String, Object?>{
          ..._targetAttributes(entry.target),
          'waiting': _pending.length,
          if (entry.actionId != null) 'action_id': entry.actionId,
        },
      );
    }
  }

  Future<void> _drain() async {
    if (_disposed || _draining) return;
    _draining = true;
    try {
      while (!_disposed && _pending.isNotEmpty) {
        if (!await _anyReady()) break;
        if (_disposed || _pending.isEmpty) break;
        final _QueueEntry entry = _pending.removeAt(0);
        await _attempt(entry);
      }
    } finally {
      _draining = false;
    }
  }

  Future<bool> _anyReady() async {
    for (final NotificationManagerNavigationAdapter adapter
        in List<NotificationManagerNavigationAdapter>.of(_adapters)) {
      if (await _isReady(adapter)) return true;
    }
    return false;
  }

  Future<bool> _isReady(NotificationManagerNavigationAdapter adapter) async {
    try {
      return await adapter.isReady;
    } catch (_) {
      return false;
    }
  }

  Future<void> _attempt(_QueueEntry entry) async {
    final NotifyNavigation target = entry.target;
    Object? lastError;

    for (final NotificationManagerNavigationAdapter adapter
        in List<NotificationManagerNavigationAdapter>.of(_adapters)) {
      if (!await _isReady(adapter)) continue;
      try {
        if (await adapter.navigate(target)) {
          _emitCompleted(entry, adapter.name, fallback: false);
          return;
        }
      } catch (error) {
        lastError = error;
      }
    }

    // Fallback route: tried once when the original target was not handled.
    final String? fallbackRoute = _config.fallbackRoute;
    if (fallbackRoute != null &&
        NotifyLinkPolicy.isSafeRoute(fallbackRoute) &&
        target.route != fallbackRoute) {
      final NotifyNavigation fallback = NotifyNavigation(
        route: fallbackRoute,
        params: <String, String>{..._config.fallbackParams, ...target.params},
      );
      for (final NotificationManagerNavigationAdapter adapter
          in List<NotificationManagerNavigationAdapter>.of(_adapters)) {
        if (!await _isReady(adapter)) continue;
        try {
          if (await adapter.navigate(fallback)) {
            _emitCompleted(entry, adapter.name, fallback: true);
            return;
          }
        } catch (error) {
          lastError = error;
        }
      }
    }

    final String reason;
    if (_adapters.isEmpty) {
      reason = 'no_adapter';
    } else if (lastError != null) {
      reason = 'error';
    } else {
      reason = 'not_handled';
    }
    _emitFailed(entry, reason, lastError: lastError);
  }

  void _emitCompleted(
    _QueueEntry entry,
    String adapterName, {
    required bool fallback,
  }) {
    if (_disposed) return;
    _events.emitNamed(
      NotificationManagerEventNames.navigationCompleted,
      notificationId: entry.notificationId,
      attributes: <String, Object?>{
        ..._targetAttributes(entry.target),
        'adapter': adapterName,
        'fallback': fallback,
        'queued_ms': _clock().difference(entry.enqueuedAt).inMilliseconds,
        if (entry.actionId != null) 'action_id': entry.actionId,
      },
    );
  }

  void _emitFailed(_QueueEntry entry, String reason, {Object? lastError}) {
    if (_disposed) return;
    _events.emitNamed(
      NotificationManagerEventNames.navigationFailed,
      notificationId: entry.notificationId,
      attributes: <String, Object?>{
        ..._targetAttributes(entry.target),
        'reason': reason,
        'queued_ms': _clock().difference(entry.enqueuedAt).inMilliseconds,
        if (lastError != null) 'error_type': lastError.runtimeType.toString(),
        if (entry.actionId != null) 'action_id': entry.actionId,
      },
    );
  }

  /// Privacy-safe target description: the route and the deep-link scheme only,
  /// never the full deep link (which may carry tokens in query parameters).
  Map<String, Object?> _targetAttributes(NotifyNavigation target) {
    final String? link = target.deepLink;
    return <String, Object?>{
      'target_type': target.route != null && link != null
          ? 'route_and_deep_link'
          : target.route != null
          ? 'route'
          : link != null
          ? 'deep_link'
          : 'empty',
      if (target.route != null) 'route': target.route,
      if (link != null) 'deep_link_scheme': NotifyLinkPolicy.schemeOf(link),
    };
  }

  void dispose() {
    _disposed = true;
    for (final StreamSubscription<bool> sub in _readinessSubs.values) {
      unawaited(sub.cancel());
    }
    _readinessSubs.clear();
    _adapters.clear();
    _pending.clear();
  }
}
