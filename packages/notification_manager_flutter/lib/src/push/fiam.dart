import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_in_app_messaging/firebase_in_app_messaging.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../events.dart';

/// Kind of Firebase In-App Messaging lifecycle callback.
enum NotificationManagerFIAMEventType {
  impression,
  clicked,
  dismissed,
  displayError,
}

/// Normalised Firebase In-App Messaging callback.
class NotificationManagerFIAMEvent {
  const NotificationManagerFIAMEvent({
    required this.type,
    required this.campaignId,
    this.campaignName,
    this.isTestMessage = false,
    this.actionUrl,
    this.dismissType,
    this.errorMessage,
  });

  final NotificationManagerFIAMEventType type;
  final String campaignId;
  final String? campaignName;
  final bool isTestMessage;
  final String? actionUrl;
  final String? dismissType;
  final String? errorMessage;
}

/// Thin adapter over the Firebase In-App Messaging SDK.
///
/// NotificationManager ships no FIAM rendering of its own: campaigns are displayed by the
/// Firebase SDK with its standard templates, completely separate from the
/// NotificationManager custom in-app UI. This adapter only forwards lifecycle callbacks
/// and exposes the handful of control APIs the Firebase plugin verifies.
abstract class NotificationManagerFIAMBackend {
  Stream<NotificationManagerFIAMEvent> get events;

  Future<void> triggerEvent(String eventName);

  Future<void> setMessagesSuppressed(bool suppressed);

  Future<void> setAutomaticDataCollectionEnabled(bool enabled);

  Future<void> dispose();
}

/// [NotificationManagerFIAMBackend] built on `firebase_in_app_messaging`.
class FirebaseFIAMBackend implements NotificationManagerFIAMBackend {
  FirebaseFIAMBackend() {
    final FirebaseInAppMessaging fiam = FirebaseInAppMessaging.instance;
    _subscriptions.add(
      fiam.onMessageImpression.listen(
        (InAppMessagingImpressionEvent event) => _emit(
          NotificationManagerFIAMEvent(
            type: NotificationManagerFIAMEventType.impression,
            campaignId: event.campaignMetadata.campaignId,
            campaignName: event.campaignMetadata.campaignName,
            isTestMessage: event.campaignMetadata.isTestMessage,
          ),
        ),
        onError: (Object error) => _emit(
          NotificationManagerFIAMEvent(
            type: NotificationManagerFIAMEventType.displayError,
            campaignId: '',
            errorMessage: error.runtimeType.toString(),
          ),
        ),
      ),
    );
    _subscriptions.add(
      fiam.onMessageClicked.listen(
        (InAppMessagingClickEvent event) => _emit(
          NotificationManagerFIAMEvent(
            type: NotificationManagerFIAMEventType.clicked,
            campaignId: event.campaignMetadata.campaignId,
            campaignName: event.campaignMetadata.campaignName,
            isTestMessage: event.campaignMetadata.isTestMessage,
            actionUrl: event.action.actionUrl,
          ),
        ),
        onError: (Object _) {},
      ),
    );
    _subscriptions.add(
      fiam.onMessageDismissed.listen(
        (InAppMessagingDismissEvent event) => _emit(
          NotificationManagerFIAMEvent(
            type: NotificationManagerFIAMEventType.dismissed,
            campaignId: event.campaignMetadata.campaignId,
            campaignName: event.campaignMetadata.campaignName,
            isTestMessage: event.campaignMetadata.isTestMessage,
            dismissType: event.dismissType.name,
          ),
        ),
        onError: (Object _) {},
      ),
    );
    _subscriptions.add(
      fiam.onMessageDisplayError.listen(
        (InAppMessagingDisplayErrorEvent event) => _emit(
          NotificationManagerFIAMEvent(
            type: NotificationManagerFIAMEventType.displayError,
            campaignId: event.campaignMetadata.campaignId,
            campaignName: event.campaignMetadata.campaignName,
            isTestMessage: event.campaignMetadata.isTestMessage,
            errorMessage: event.errorMessage,
          ),
        ),
        onError: (Object _) {},
      ),
    );
  }

  final StreamController<NotificationManagerFIAMEvent> _controller =
      StreamController<NotificationManagerFIAMEvent>.broadcast();
  final List<StreamSubscription<Object?>> _subscriptions =
      <StreamSubscription<Object?>>[];

  void _emit(NotificationManagerFIAMEvent event) {
    if (!_controller.isClosed) _controller.add(event);
  }

  FirebaseInAppMessaging get _fiam => FirebaseInAppMessaging.instance;

  @override
  Stream<NotificationManagerFIAMEvent> get events => _controller.stream;

  @override
  Future<void> triggerEvent(String eventName) => _fiam.triggerEvent(eventName);

  @override
  Future<void> setMessagesSuppressed(bool suppressed) =>
      _fiam.setMessagesSuppressed(suppressed);

  @override
  Future<void> setAutomaticDataCollectionEnabled(bool enabled) =>
      _fiam.setAutomaticDataCollectionEnabled(enabled);

  @override
  Future<void> dispose() async {
    for (final StreamSubscription<Object?> subscription in _subscriptions) {
      await subscription.cancel();
    }
    _subscriptions.clear();
    await _controller.close();
  }
}

/// App-facing Firebase In-App Messaging API at `NotificationManager.instance.fiam`.
///
/// FIAM is only available when Firebase initialised successfully (through
/// `NotificationManager.configure` with `firebaseEnabled: true` and a working
/// `FirebaseMessagingTransport`) and `config.fiam.enabled` is `true`. Every
/// method returns `false` and emits an error event when FIAM is unavailable;
/// nothing throws.
///
/// Lifecycle callbacks are re-emitted on the NotificationManager event stream:
/// * `inapp_message_impression`, `inapp_message_clicked`,
///   `inapp_message_dismissed`, `inapp_message_display_error` with
///   `source: 'fiam'` and `campaign_id` (never the campaign body or action URL).
/// * `fiam_trigger_sent` after a contextual trigger was handed to Firebase.
class NotificationManagerFIAM {
  NotificationManagerFIAM({required this._events});

  static final RegExp _eventName = RegExp(r'^[A-Za-z0-9_.\-]{1,100}$');

  final NotificationManagerEventBus _events;
  NotificationManagerFIAMBackend? _backend;
  StreamSubscription<NotificationManagerFIAMEvent>? _subscription;

  /// Whether a Firebase In-App Messaging backend is attached.
  bool get isAvailable => _backend != null;

  /// Attaches [backend] and starts forwarding lifecycle callbacks. Calling it
  /// again while attached is a no-op.
  void attach(NotificationManagerFIAMBackend backend) {
    if (_backend != null) return;
    _backend = backend;
    _subscription = backend.events.listen(_forward, onError: (Object _) {});
  }

  /// Detaches the backend (used by `NotificationManager.dispose`).
  Future<void> detach() async {
    final NotificationManagerFIAMBackend? backend = _backend;
    _backend = null;
    await _subscription?.cancel();
    _subscription = null;
    if (backend != null) {
      try {
        await backend.dispose();
      } catch (_) {
        // Disposal failures are irrelevant once the SDK is tearing down.
      }
    }
  }

  /// Sends a contextual trigger to Firebase In-App Messaging.
  ///
  /// [eventName] must be 1-100 characters of `[A-Za-z0-9_.-]`. Returns `true`
  /// when Firebase accepted the trigger. Emits `fiam_trigger_sent` on success
  /// and `notification_delivery_error` (`stage: 'fiam'`) on failure.
  Future<bool> triggerEvent(String eventName) async {
    if (!_eventName.hasMatch(eventName)) {
      _emitError('trigger', 'invalid_event_name');
      return false;
    }
    final NotificationManagerFIAMBackend? backend = _backend;
    if (backend == null) {
      _emitError('trigger', 'fiam_unavailable');
      return false;
    }
    try {
      await backend.triggerEvent(eventName);
      _events.emitNamed(
        NotificationManagerEventNames.fiamTriggerSent,
        attributes: <String, Object?>{'event_name': eventName},
      );
      return true;
    } catch (error) {
      _emitError('trigger', _errorCode(error));
      return false;
    }
  }

  /// Suppresses or re-enables automatic FIAM display for this session.
  Future<bool> setMessagesSuppressed(bool suppressed) async {
    final NotificationManagerFIAMBackend? backend = _backend;
    if (backend == null) {
      _emitError('suppress', 'fiam_unavailable');
      return false;
    }
    try {
      await backend.setMessagesSuppressed(suppressed);
      return true;
    } catch (error) {
      _emitError('suppress', _errorCode(error));
      return false;
    }
  }

  /// Enables or disables automatic data collection for FIAM.
  Future<bool> setAutomaticDataCollectionEnabled(bool enabled) async {
    final NotificationManagerFIAMBackend? backend = _backend;
    if (backend == null) {
      _emitError('auto_data_collection', 'fiam_unavailable');
      return false;
    }
    try {
      await backend.setAutomaticDataCollectionEnabled(enabled);
      return true;
    } catch (error) {
      _emitError('auto_data_collection', _errorCode(error));
      return false;
    }
  }

  void _forward(NotificationManagerFIAMEvent event) {
    final Map<String, Object?> attributes = <String, Object?>{
      'source': 'fiam',
      if (event.campaignId.isNotEmpty) 'campaign_id': event.campaignId,
      if (event.isTestMessage) 'test_message': true,
    };
    switch (event.type) {
      case NotificationManagerFIAMEventType.impression:
        _events.emitNamed(
          NotificationManagerEventNames.inAppMessageImpression,
          attributes: attributes,
        );
      case NotificationManagerFIAMEventType.clicked:
        _events.emitNamed(
          NotificationManagerEventNames.inAppMessageClicked,
          attributes: <String, Object?>{
            ...attributes,
            if (event.actionUrl != null) 'has_action_url': true,
          },
        );
      case NotificationManagerFIAMEventType.dismissed:
        _events.emitNamed(
          NotificationManagerEventNames.inAppMessageDismissed,
          attributes: <String, Object?>{
            ...attributes,
            if (event.dismissType != null) 'reason': event.dismissType,
          },
        );
      case NotificationManagerFIAMEventType.displayError:
        _events.emitNamed(
          NotificationManagerEventNames.inAppMessageDisplayError,
          attributes: <String, Object?>{
            ...attributes,
            'source': 'fiam',
            if (event.errorMessage != null) 'error_type': event.errorMessage,
          },
        );
    }
  }

  void _emitError(String stage, String code) {
    _events.emitNamed(
      NotificationManagerEventNames.notificationDeliveryError,
      attributes: <String, Object?>{'stage': stage, 'error_code': code},
    );
  }

  static String _errorCode(Object error) {
    if (error is FirebaseException) return error.code;
    return error.runtimeType.toString();
  }
}
