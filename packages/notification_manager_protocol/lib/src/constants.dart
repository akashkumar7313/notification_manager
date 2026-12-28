/// Shared constants for the NotificationManager protocol v1.0.
///
/// The TypeScript implementation in `js/src/constants.ts` and the native Kotlin /
/// Swift parsers MUST use the same values. They are covered by the shared fixtures
/// in `fixtures/`.
library;

/// Current payload schema version.
const String notificationManagerSchemaVersion = '1.0';

/// Payload size limits.
class NotificationManagerPayloadLimits {
  NotificationManagerPayloadLimits._();

  /// Hard upper bound for the raw incoming payload JSON (bytes).
  static const int maxRawBytes = 8192;

  /// Advisory threshold: keep `notification_manager_payload` well below this so the whole
  /// FCM message (title, notification block, data...) stays under 4096 bytes.
  static const int fcmSafeBytes = 3800;

  /// FCM's documented maximum message size (bytes). Informational only.
  static const int fcmMessageBytes = 4096;

  static const int maxIdLength = 128;
  static const int maxTypeLength = 64;
  static const int maxTitleLength = 200;
  static const int maxBodyLength = 2000;
  static const int maxUrlLength = 2048;
  static const int maxIconLength = 64;
  static const int maxRouteLength = 256;
  static const int maxActions = 3;
  static const int maxActionIdLength = 64;
  static const int maxActionTitleLength = 40;
  static const int maxDataEntries = 50;
  static const int maxDataKeyLength = 64;
  static const int maxDataValueLength = 1024;
  static const int maxParamEntries = 30;
  static const int maxParamKeyLength = 64;
  static const int maxParamValueLength = 512;
  static const int maxTagLength = 128;
  static const int maxBadge = 999999;
  static const int minTtlSeconds = 1;
  static const int maxTtlSeconds = 604800; // 7 days
  static const int maxInAppDurationMs = 120000; // 2 minutes; 0 = persistent
}

/// Regular expressions shared with the other implementations.
class NotificationManagerPatterns {
  NotificationManagerPatterns._();

  static final RegExp id = RegExp(r'^[A-Za-z0-9_.:%\-]+$');
  // NOTE: "%" is permitted because FCM message ids look like "0:1700000000000000%abc"
  // and are used as fallback ids when a payload is derived from FCM fields.
  static final RegExp type = RegExp(r'^[A-Za-z0-9_.\-]+$');
  static final RegExp slug = RegExp(r'^[A-Za-z0-9_.\-]+$');
  static final RegExp tag = RegExp(r'^[A-Za-z0-9_.:\-]+$');
  static final RegExp sound = RegExp(r'^[A-Za-z0-9_.\-]+$');
  static final RegExp urlScheme = RegExp(r'^[a-zA-Z][a-zA-Z0-9+.\-]*$');
  static final RegExp route = RegExp(r'^/?[A-Za-z0-9_][A-Za-z0-9_./:\-]*$');
}

/// Built-in notification types. Custom types are allowed; they use the generic
/// card style unless `style` is provided.
class NotificationManagerTypes {
  NotificationManagerTypes._();

  static const String order = 'order';
  static const String chat = 'chat';
  static const String promo = 'promo';
  static const String system = 'system';
  static const String custom = 'custom';
}

/// Presentation hints for the custom in-app UI engine.
class NotificationManagerStyles {
  NotificationManagerStyles._();

  static const String minimal = 'minimal';
  static const String material = 'material';
  static const String card = 'card';
  static const String promo = 'promo';
  static const String image = 'image';
  static const String fullscreen = 'fullscreen';
  static const String chat = 'chat';
  static const String order = 'order';
  static const String none = 'none';

  static const Set<String> all = {
    minimal,
    material,
    card,
    promo,
    image,
    fullscreen,
    chat,
    order,
    none,
  };
}

/// Priorities supported by the payload.
class NotificationManagerPriority {
  NotificationManagerPriority._();

  static const String high = 'high';
  static const String normal = 'normal';
  static const String low = 'low';
  static const Set<String> all = {high, normal, low};
}

/// Sound keywords. Anything else that matches [NotificationManagerPatterns.sound] is a
/// custom sound name (Android `res/raw/<name>`, iOS bundled sound file).
class NotificationManagerSound {
  NotificationManagerSound._();

  static const String defaultSound = 'default';
  static const String none = 'none';
}

/// In-app vertical position.
class NotificationManagerInAppPosition {
  NotificationManagerInAppPosition._();

  static const String top = 'top';
  static const String bottom = 'bottom';
  static const Set<String> all = {top, bottom};
}

/// Built-in icon keys. Unknown keys are accepted; clients fall back to a default icon.
class NotificationManagerIcons {
  NotificationManagerIcons._();

  static const String order = 'order';
  static const String chat = 'chat';
  static const String promo = 'promo';
  static const String system = 'system';
  static const String info = 'info';
  static const String warning = 'warning';
  static const String success = 'success';
  static const String error = 'error';
  static const String bell = 'bell';
}

/// Stable error codes produced by the payload parser.
class NotificationManagerErrorCodes {
  NotificationManagerErrorCodes._();

  static const String invalidJson = 'invalid_json';
  static const String payloadNotObject = 'payload_not_object';
  static const String payloadTooLarge = 'payload_too_large';
  static const String missingRequired = 'missing_required';
  static const String invalidType = 'invalid_type';
  static const String emptyValue = 'empty_value';
  static const String invalidFormat = 'invalid_format';
  static const String tooLong = 'too_long';
  static const String unsupportedSchemaVersion = 'unsupported_schema_version';
  static const String payloadExpired = 'payload_expired';
}

/// Stable warning codes produced by the payload parser.
class NotificationManagerWarningCodes {
  NotificationManagerWarningCodes._();

  static const String schemaVersionDefaulted = 'schema_version_defaulted';
  static const String unknownField = 'unknown_field';
  static const String droppedInvalidField = 'dropped_invalid_field';
  static const String coercedToString = 'coerced_to_string';
  static const String tooManyEntries = 'too_many_entries';
  static const String actionsTruncated = 'actions_truncated';
  static const String droppedDuplicateAction = 'dropped_duplicate_action';
  static const String payloadCloseToFcmLimit = 'payload_close_to_fcm_limit';
  static const String payloadDerivedFromFcm = 'payload_derived_from_fcm';
}

/// Keys used inside the FCM `data` map when transporting a payload.
class NotificationManagerFcmKeys {
  NotificationManagerFcmKeys._();

  static const String payload = 'notification_manager_payload';
  static const String id = 'notification_manager_id';
  static const String type = 'notification_manager_type';
}

/// Default Android notification channel id used when neither the payload nor
/// the SDK configuration defines one.
const String notificationManagerDefaultChannelId =
    'notification_manager_default';
