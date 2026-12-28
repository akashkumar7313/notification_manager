import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart'
    show NotificationManagerPermissionStatus;

/// Error raised by a [NotificationManagerPushTransport] implementation.
///
/// [stage] is a stable identifier (`firebase_init`, `token`, `permission`,
/// `initial_message`) used in `notification_delivery_error` events. [code] is
/// a short machine-readable reason (for example a Firebase error code) and
/// must never contain credentials or message content.
class NotificationManagerTransportException implements Exception {
  const NotificationManagerTransportException(this.stage, this.code);

  final String stage;
  final String code;

  @override
  String toString() => 'NotificationManagerTransportException($stage: $code)';
}

/// Remote push transport consumed by NotificationManager.
///
/// NotificationManager owns parsing, deduplication, inbox storage, presentation decisions
/// and events. A transport only delivers raw FCM-shaped message maps and
/// tokens. The default implementation is `FirebaseMessagingTransport`; tests
/// and alternative providers can inject their own.
///
/// Message maps follow the shape produced by
/// `FirebaseMessagingTransport.remoteMessageToMap`:
///
/// ```json
/// {
///   "messageId": "0:1700000000000000%abc",
///   "from": "1234567890",
///   "sentTime": 1700000000000,
///   "data": {"notification_manager_payload": "{...}"},
///   "notification": {"title": "...", "body": "...",
///     "android": {"imageUrl": "..."}, "apple": {"imageUrl": "..."}}
/// }
/// ```
abstract class NotificationManagerPushTransport {
  /// Initialises the push SDK (for example `Firebase.initializeApp`).
  ///
  /// Throws [NotificationManagerTransportException] on failure. NotificationManager catches it, emits
  /// `notification_delivery_error` and keeps all local features working.
  Future<void> initialize();

  /// Returns the current device token, or `null` when none is available yet.
  ///
  /// Throws [NotificationManagerTransportException] on failure.
  Future<String?> getToken();

  /// Emits whenever the device token rotates.
  Stream<String> get onTokenRefresh;

  /// Foreground messages.
  Stream<Map<String, Object?>> get onMessage;

  /// Messages the user tapped while the app was in the background (or from a
  /// notification that was still shown after the app was backgrounded).
  Stream<Map<String, Object?>> get onMessageOpenedApp;

  /// The message that launched the app from a terminated state, consumed once.
  Future<Map<String, Object?>?> getInitialMessage();

  /// Requests notification permission through the push SDK (and on iOS
  /// registers for remote notifications / APNs).
  ///
  /// Throws [NotificationManagerTransportException] on failure.
  Future<NotificationManagerPermissionStatus> requestPermission();

  Future<void> dispose();

  // Deprecated-free convenience: platforms without a configurable push
  // provider simply do not implement this interface.
}
