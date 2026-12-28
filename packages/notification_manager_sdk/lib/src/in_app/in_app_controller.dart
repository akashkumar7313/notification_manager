import 'dart:async';
import 'dart:collection';

import 'package:flutter/foundation.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../config.dart';
import '../events.dart';
import 'in_app_message.dart';

/// Queue and lifecycle manager behind the custom in-app notification UI.
///
/// The controller is UI-agnostic so it can be unit tested without widgets. In
/// an app it is driven by `NotificationManagerInAppHost` (mounted in `MaterialApp.builder`)
/// and by `NotificationManager` itself:
///
/// * [requestDisplay] is called for foreground pushes. The message is queued
///   and shown once a host is attached and the app is resumed.
/// * [attachHost] / [detachHost] track whether a host is mounted.
/// * [setAppResumed] tracks the app lifecycle; while backgrounded the current
///   message stays on screen and its auto-dismiss timer is paused.
/// * [tap], [selectAction] and [dismiss] are the user interactions, each
///   guarded by the entry id so a message that is animating out can never
///   affect the message replacing it.
class NotificationManagerInAppController extends ChangeNotifier {
  NotificationManagerInAppController({
    required this._config,
    required this._events,
    this._onTap,
    this._onAction,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  final NotificationManagerInAppConfig _config;
  final NotificationManagerEventBus _events;
  final void Function(NotificationManagerInAppMessage message)? _onTap;
  final void Function(
    NotificationManagerInAppMessage message,
    NotifyAction action,
  )?
  _onAction;
  final DateTime Function() _clock;

  final Queue<NotificationManagerInAppMessage> _pending =
      Queue<NotificationManagerInAppMessage>();

  NotificationManagerInAppMessage? _current;
  int _nextEntryId = 0;
  int _hostCount = 0;
  bool _appResumed = true;
  bool _disposed = false;

  Timer? _timer;
  Duration? _remaining;
  DateTime? _timerStartedAt;

  /// The configuration this controller was created with.
  NotificationManagerInAppConfig get config => _config;

  /// The message currently on screen, if any.
  NotificationManagerInAppMessage? get current => _current;

  /// Messages waiting behind [current], oldest first.
  List<NotificationManagerInAppMessage> get pending =>
      List<NotificationManagerInAppMessage>.unmodifiable(_pending);

  int get pendingCount => _pending.length;

  bool get isShowing => _current != null;

  /// Whether at least one host widget is mounted.
  bool get hostAttached => _hostCount > 0;

  /// Whether the app is in the foreground (resumed).
  bool get appResumed => _appResumed;

  /// Remaining auto-dismiss time of the current message, or `null` when the
  /// message is persistent or nothing is showing.
  Duration? get remainingDuration => _remaining;

  /// Recommends whether [payload] should use the custom UI when the app is in
  /// the foreground.
  bool isEligible(NotifyPayload payload) {
    if (!_config.enabled) return false;
    final inApp = payload.inApp;
    if (inApp != null && inApp.enabled == false) return false;
    if (normalizeNotificationManagerInAppStyle(payload.effectiveStyle) ==
        NotificationManagerStyles.none) {
      return false;
    }
    return true;
  }

  /// Accepts [payload] for custom in-app presentation.
  ///
  /// Returns `false` when the custom UI is disabled by configuration, the
  /// payload opts out (`in_app.enabled = false`) or its style is `none`. In
  /// that case the caller decides whether to fall back to a system
  /// notification.
  ///
  /// When the waiting queue already holds [NotificationManagerInAppConfig.maxQueue]
  /// messages, the oldest waiting message is dropped and reported through
  /// `inapp_message_display_error` (`queue_overflow`).
  bool requestDisplay(NotifyPayload payload) {
    if (_disposed || !isEligible(payload)) return false;
    final inApp = payload.inApp;
    final String style = normalizeNotificationManagerInAppStyle(
      payload.effectiveStyle,
    );
    String position = inApp?.position ?? _config.defaultPosition;
    if (position != NotificationManagerInAppPosition.top &&
        position != NotificationManagerInAppPosition.bottom) {
      position = _config.defaultPosition;
    }
    Duration duration;
    final int? durationMs = inApp?.durationMs;
    if (durationMs != null) {
      duration = Duration(milliseconds: durationMs);
    } else {
      duration = _config.defaultDuration;
    }
    if (duration.isNegative) duration = Duration.zero;

    while (_pending.length >= _config.maxQueue) {
      final NotificationManagerInAppMessage dropped = _pending.removeFirst();
      _emitDisplayError(dropped, 'queue_overflow');
    }

    final message = NotificationManagerInAppMessage(
      entryId: _nextEntryId++,
      payload: payload,
      style: style,
      position: position,
      duration: duration,
      dismissible: inApp?.dismissible ?? _config.defaultDismissible,
      enqueuedAt: _clock(),
    );
    _pending.addLast(message);
    _maybeAdvance();
    _notify();
    return true;
  }

  /// Registers a mounted host. Call from the host widget's `initState`.
  void attachHost() {
    if (_disposed) return;
    _hostCount++;
    _maybeAdvance();
    _notify();
  }

  /// Unregisters a host. Call from the host widget's `dispose`. The message on
  /// screen stays current; it resumes when another host attaches.
  void detachHost() {
    if (_hostCount == 0) return;
    _hostCount--;
    _pauseTimer();
    scheduleMicrotask(_notify);
  }

  /// Called by the host from `WidgetsBindingObserver` lifecycle changes.
  /// Only [AppLifecycleState.resumed] shows messages and runs the timer.
  void setAppResumed(bool resumed) {
    if (_disposed || _appResumed == resumed) return;
    _appResumed = resumed;
    if (!resumed) {
      _pauseTimer();
    } else if (_current == null) {
      _maybeAdvance();
    } else {
      _resumeTimer();
    }
    _notify();
  }

  /// The user tapped the body of the current message. Emits
  /// `inapp_message_clicked`, invokes the tap callback (navigation + notification
  /// click event live in `NotificationManager`) and removes the message.
  void tap([int? entryId]) {
    final NotificationManagerInAppMessage? message = _guardedCurrent(entryId);
    if (message == null) return;
    _emitClicked(message);
    _finish();
    try {
      _onTap?.call(message);
    } catch (_) {
      // Consumer callbacks must never break the SDK.
    }
    _afterFinish();
  }

  /// The user tapped the action button [actionId] of the current message.
  /// Unknown or disabled actions are ignored.
  void selectAction(String actionId, {int? entryId}) {
    final NotificationManagerInAppMessage? message = _guardedCurrent(entryId);
    if (message == null) return;
    NotifyAction? selected;
    for (final NotifyAction action in message.payload.actions) {
      if (action.id == actionId) {
        selected = action;
        break;
      }
    }
    if (selected == null) return;
    _emitClicked(message, action: selected);
    _finish();
    try {
      _onAction?.call(message, selected);
    } catch (_) {
      // Consumer callbacks must never break the SDK.
    }
    _afterFinish();
  }

  /// Dismisses the current message (close button, swipe, barrier tap, host
  /// action). Emits `inapp_message_dismissed` only for [NotificationManagerInAppDismissReason.user],
  /// [NotificationManagerInAppDismissReason.timeout] and
  /// [NotificationManagerInAppDismissReason.programmatic]; taps and actions are reported as
  /// `inapp_message_clicked` instead.
  void dismiss([
    NotificationManagerInAppDismissReason reason =
        NotificationManagerInAppDismissReason.user,
    int? entryId,
  ]) {
    final NotificationManagerInAppMessage? message = _guardedCurrent(entryId);
    if (message == null) return;
    _finish();
    if (reason == NotificationManagerInAppDismissReason.user ||
        reason == NotificationManagerInAppDismissReason.timeout ||
        reason == NotificationManagerInAppDismissReason.programmatic) {
      _events.emitNamed(
        NotificationManagerEventNames.inAppMessageDismissed,
        notificationId: message.payload.id,
        attributes: <String, Object?>{
          ..._messageAttributes(message),
          'reason': reason.name,
        },
      );
    }
    _afterFinish();
  }

  /// Removes every waiting message and dismisses the current one with
  /// [NotificationManagerInAppDismissReason.programmatic]. Used by `NotificationManager.dispose`.
  void clear() {
    while (_pending.isNotEmpty) {
      _pending.removeFirst();
    }
    final NotificationManagerInAppMessage? current = _current;
    if (current != null) {
      _finish();
      _events.emitNamed(
        NotificationManagerEventNames.inAppMessageDismissed,
        notificationId: current.payload.id,
        attributes: <String, Object?>{
          ..._messageAttributes(current),
          'reason': 'programmatic',
        },
      );
    }
    _notify();
  }

  // ---- internals ----------------------------------------------------------

  NotificationManagerInAppMessage? _guardedCurrent(int? entryId) {
    final NotificationManagerInAppMessage? message = _current;
    if (_disposed || message == null) return null;
    if (entryId != null && message.entryId != entryId) return null;
    return message;
  }

  void _afterFinish() {
    _maybeAdvance();
    _notify();
  }

  void _maybeAdvance() {
    if (_disposed) return;
    if (_current != null) return;
    if (!hostAttached || !_appResumed) return;
    if (_pending.isEmpty) return;

    final NotificationManagerInAppMessage message = _pending.removeFirst();
    _current = message;
    _remaining = message.duration > Duration.zero ? message.duration : null;
    _events.emitNamed(
      NotificationManagerEventNames.inAppMessageImpression,
      notificationId: message.payload.id,
      attributes: <String, Object?>{
        ..._messageAttributes(message),
        'queued_ms': _clock().difference(message.enqueuedAt).inMilliseconds,
      },
    );
    _resumeTimer();
  }

  void _finish() {
    _cancelTimer();
    _current = null;
    _remaining = null;
  }

  void _resumeTimer() {
    final NotificationManagerInAppMessage? message = _current;
    if (message == null || !_appResumed) return;
    Duration? remaining = _remaining;
    if (remaining == null) return;
    if (remaining <= Duration.zero) {
      // Elapsed while paused: expire on the next microtask so callers always
      // see a consistent state right after setAppResumed / requestDisplay.
      final int entryId = message.entryId;
      scheduleMicrotask(() {
        if (_disposed) return;
        if (_current?.entryId == entryId) {
          dismiss(NotificationManagerInAppDismissReason.timeout, entryId);
        }
      });
      return;
    }
    if (_timer != null) return;
    _timerStartedAt = _clock();
    _remaining = remaining;
    _timer = Timer(remaining, () {
      _timer = null;
      if (_disposed || _current?.entryId != message.entryId) return;
      dismiss(NotificationManagerInAppDismissReason.timeout, message.entryId);
    });
  }

  void _pauseTimer() {
    final NotificationManagerInAppMessage? message = _current;
    if (message == null) return;
    if (_timer == null) return;
    _timer!.cancel();
    _timer = null;
    final Duration? remaining = _remaining;
    if (remaining == null) return;
    final startedAt = _timerStartedAt;
    if (startedAt != null) {
      final Duration elapsed = _clock().difference(startedAt);
      final Duration left = remaining - elapsed;
      _remaining = left.isNegative ? Duration.zero : left;
    }
  }

  void _cancelTimer() {
    _timer?.cancel();
    _timer = null;
    _timerStartedAt = null;
  }

  Map<String, Object?> _messageAttributes(
    NotificationManagerInAppMessage message,
  ) => <String, Object?>{
    'source': 'in_app',
    'style': message.style,
    'type': message.payload.type,
    'position': message.isModal ? 'center' : message.position,
  };

  void _emitClicked(
    NotificationManagerInAppMessage message, {
    NotifyAction? action,
  }) {
    _events.emitNamed(
      NotificationManagerEventNames.inAppMessageClicked,
      notificationId: message.payload.id,
      attributes: <String, Object?>{
        ..._messageAttributes(message),
        'interaction': action == null ? 'body' : 'action',
        if (action != null) 'action_id': action.id,
      },
    );
  }

  void _emitDisplayError(NotificationManagerInAppMessage message, String code) {
    _events.emitNamed(
      NotificationManagerEventNames.inAppMessageDisplayError,
      notificationId: message.payload.id,
      attributes: <String, Object?>{
        ..._messageAttributes(message),
        'reason': code,
      },
    );
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _cancelTimer();
    _pending.clear();
    _current = null;
    super.dispose();
  }
}
