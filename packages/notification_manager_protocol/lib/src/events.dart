import 'payload.dart' show formatUtcIso8601;

/// Canonical NotificationManager event names (identical in Flutter, React Native, Kotlin and Swift).
class NotificationManagerEventNames {
  NotificationManagerEventNames._();

  static const String sdkInitialized = 'sdk_initialized';
  static const String tokenGenerated = 'token_generated';
  static const String tokenRefreshed = 'token_refreshed';
  static const String permissionGranted = 'permission_granted';
  static const String permissionDenied = 'permission_denied';
  static const String notificationReceived = 'notification_received';
  static const String notificationDisplayed = 'notification_displayed';
  static const String notificationClicked = 'notification_clicked';
  static const String notificationOpened = 'notification_opened';
  static const String notificationDismissed = 'notification_dismissed';
  static const String notificationActionClicked = 'notification_action_clicked';
  static const String notificationDeliveryError = 'notification_delivery_error';
  static const String notificationScheduled = 'notification_scheduled';
  static const String notificationScheduleCanceled =
      'notification_schedule_canceled';
  static const String notificationRead = 'notification_read';
  static const String notificationDeleted = 'notification_deleted';
  static const String inboxCleared = 'inbox_cleared';
  static const String inboxUpdated = 'inbox_updated';
  static const String inboxSynced = 'inbox_synced';
  static const String inboxSyncFailed = 'inbox_sync_failed';
  static const String inAppMessageImpression = 'inapp_message_impression';
  static const String inAppMessageClicked = 'inapp_message_clicked';
  static const String inAppMessageDismissed = 'inapp_message_dismissed';
  static const String inAppMessageDisplayError = 'inapp_message_display_error';
  static const String fiamTriggerSent = 'fiam_trigger_sent';
  static const String navigationQueued = 'navigation_queued';
  static const String navigationCompleted = 'navigation_completed';
  static const String navigationFailed = 'navigation_failed';
  static const String audioPlaybackStateChanged =
      'audio_playback_state_changed';
  static const String audioPlaybackError = 'audio_playback_error';

  static const Set<String> all = {
    sdkInitialized,
    tokenGenerated,
    tokenRefreshed,
    permissionGranted,
    permissionDenied,
    notificationReceived,
    notificationDisplayed,
    notificationClicked,
    notificationOpened,
    notificationDismissed,
    notificationActionClicked,
    notificationDeliveryError,
    notificationScheduled,
    notificationScheduleCanceled,
    notificationRead,
    notificationDeleted,
    inboxCleared,
    inboxUpdated,
    inboxSynced,
    inboxSyncFailed,
    inAppMessageImpression,
    inAppMessageClicked,
    inAppMessageDismissed,
    inAppMessageDisplayError,
    fiamTriggerSent,
    navigationQueued,
    navigationCompleted,
    navigationFailed,
    audioPlaybackStateChanged,
    audioPlaybackError,
  };
}

/// How reliably an event can be measured on the device.
class NotificationManagerEventReliability {
  NotificationManagerEventReliability._();

  /// Measured locally by the SDK (e.g. inbox state, permission result).
  static const String onDevice = 'on_device';

  /// Observed only when the OS/Firebase chooses to invoke the app (taps,
  /// background display, dismissals of OS-rendered notifications).
  static const String osDependent = 'os_dependent';

  /// Exists only inside Firebase In-App Messaging / Firebase Analytics.
  static const String firebaseConsoleOnly = 'firebase_console_only';

  /// Requires the developer's backend (e.g. confirmed delivery to device).
  static const String backendRequired = 'backend_required';

  static const Map<String, String> _reliability = {
    NotificationManagerEventNames.sdkInitialized: onDevice,
    NotificationManagerEventNames.tokenGenerated: onDevice,
    NotificationManagerEventNames.tokenRefreshed: onDevice,
    NotificationManagerEventNames.permissionGranted: onDevice,
    NotificationManagerEventNames.permissionDenied: onDevice,
    NotificationManagerEventNames.notificationReceived: osDependent,
    NotificationManagerEventNames.notificationDisplayed: osDependent,
    NotificationManagerEventNames.notificationClicked: osDependent,
    NotificationManagerEventNames.notificationOpened: osDependent,
    NotificationManagerEventNames.notificationDismissed: osDependent,
    NotificationManagerEventNames.notificationActionClicked: osDependent,
    NotificationManagerEventNames.notificationDeliveryError: onDevice,
    NotificationManagerEventNames.notificationScheduled: onDevice,
    NotificationManagerEventNames.notificationScheduleCanceled: onDevice,
    NotificationManagerEventNames.notificationRead: onDevice,
    NotificationManagerEventNames.notificationDeleted: onDevice,
    NotificationManagerEventNames.inboxCleared: onDevice,
    NotificationManagerEventNames.inboxUpdated: onDevice,
    NotificationManagerEventNames.inboxSynced: onDevice,
    NotificationManagerEventNames.inboxSyncFailed: onDevice,
    NotificationManagerEventNames.inAppMessageImpression: onDevice,
    NotificationManagerEventNames.inAppMessageClicked: onDevice,
    NotificationManagerEventNames.inAppMessageDismissed: onDevice,
    NotificationManagerEventNames.inAppMessageDisplayError: onDevice,
    NotificationManagerEventNames.fiamTriggerSent: onDevice,
    NotificationManagerEventNames.navigationQueued: onDevice,
    NotificationManagerEventNames.navigationCompleted: onDevice,
    NotificationManagerEventNames.navigationFailed: onDevice,
    NotificationManagerEventNames.audioPlaybackStateChanged: onDevice,
    NotificationManagerEventNames.audioPlaybackError: onDevice,
  };

  static String of(String eventName) => _reliability[eventName] ?? onDevice;
}

/// A single analytics/event envelope emitted by NotificationManager.
class NotificationManagerEvent {
  NotificationManagerEvent({
    required this.id,
    required this.name,
    required this.timestamp,
    this.notificationId,
    this.attributes = const <String, Object?>{},
    this.source = 'sdk',
  });

  final String id;
  final String name;

  /// UTC timestamp.
  final DateTime timestamp;
  final String? notificationId;

  /// Flat primitive attributes (string, num, bool). No nested objects.
  final Map<String, Object?> attributes;

  /// Emitting layer: `sdk`, `native`, `fcm`, `fiam`, `custom`.
  final String source;

  static int _counter = 0;

  /// Creates an event with a locally unique id.
  factory NotificationManagerEvent.create({
    required String name,
    String? notificationId,
    Map<String, Object?> attributes = const <String, Object?>{},
    String source = 'sdk',
    DateTime? timestamp,
    String? id,
  }) {
    final ts = (timestamp ?? DateTime.now()).toUtc();
    final micros = ts.microsecondsSinceEpoch;
    _counter = (_counter + 1) % 1000000;
    return NotificationManagerEvent(
      id: id ?? 'evt_${micros}_$_counter',
      name: name,
      timestamp: ts,
      notificationId: notificationId,
      attributes: Map<String, Object?>.unmodifiable(attributes),
      source: source,
    );
  }

  Map<String, Object?> toMap() => <String, Object?>{
    'id': id,
    'name': name,
    'timestamp': formatUtcIso8601(timestamp),
    if (notificationId != null) 'notification_id': notificationId,
    'attributes': Map<String, Object?>.of(attributes),
    'source': source,
  };

  factory NotificationManagerEvent.fromMap(Map<String, Object?> map) =>
      NotificationManagerEvent(
        id: map['id'] as String? ?? '',
        name: map['name'] as String,
        timestamp: DateTime.parse(map['timestamp'] as String).toUtc(),
        notificationId: map['notification_id'] as String?,
        attributes: map['attributes'] is Map
            ? Map<String, Object?>.from(map['attributes'] as Map)
            : const <String, Object?>{},
        source: map['source'] as String? ?? 'sdk',
      );

  @override
  String toString() =>
      'NotificationManagerEvent($name${notificationId == null ? '' : ' · $notificationId'})';
}
