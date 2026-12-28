/**
 * Shared constants for the NotificationManager protocol v1.0.
 * Mirrors packages/notification_manager_protocol/lib/src/constants.dart. Keep both in sync.
 */

export const NOTIFICATION_MANAGER_SCHEMA_VERSION = '1.0';

export const NotificationManagerPayloadLimits = {
  maxRawBytes: 8192,
  fcmSafeBytes: 3800,
  fcmMessageBytes: 4096,
  maxIdLength: 128,
  maxTypeLength: 64,
  maxTitleLength: 200,
  maxBodyLength: 2000,
  maxUrlLength: 2048,
  maxIconLength: 64,
  maxRouteLength: 256,
  maxActions: 3,
  maxActionIdLength: 64,
  maxActionTitleLength: 40,
  maxDataEntries: 50,
  maxDataKeyLength: 64,
  maxDataValueLength: 1024,
  maxParamEntries: 30,
  maxParamKeyLength: 64,
  maxParamValueLength: 512,
  maxTagLength: 128,
  maxBadge: 999999,
  minTtlSeconds: 1,
  maxTtlSeconds: 604800,
  maxInAppDurationMs: 120000,
} as const;

export const NotificationManagerPatterns = {
  // "%" is permitted because FCM message ids look like "0:1700000000000000%abc".
  id: /^[A-Za-z0-9_.:%-]+$/,
  type: /^[A-Za-z0-9_.-]+$/,
  slug: /^[A-Za-z0-9_.-]+$/,
  tag: /^[A-Za-z0-9_.:-]+$/,
  sound: /^[A-Za-z0-9_.-]+$/,
  urlScheme: /^[a-zA-Z][a-zA-Z0-9+.-]*$/,
  route: /^\/?[A-Za-z0-9_][A-Za-z0-9_./:-]*$/,
  dataKey: /^[A-Za-z0-9_.-]{1,64}$/,
} as const;

export const NotificationManagerTypes = {
  order: 'order',
  chat: 'chat',
  promo: 'promo',
  system: 'system',
  custom: 'custom',
} as const;

export const NotificationManagerStyles = {
  all: ['minimal', 'material', 'card', 'promo', 'image', 'fullscreen', 'chat', 'order', 'none'] as const,
};
export type NotificationManagerStyle = (typeof NotificationManagerStyles.all)[number];

export const NotificationManagerPriority = {
  all: ['high', 'normal', 'low'] as const,
};
export type NotificationManagerPriorityValue = (typeof NotificationManagerPriority.all)[number];

export const NotificationManagerSound = {
  defaultSound: 'default',
  none: 'none',
} as const;

export const NotificationManagerInAppPosition = {
  all: ['top', 'bottom'] as const,
};
export type NotificationManagerInAppPositionValue = (typeof NotificationManagerInAppPosition.all)[number];

export const NotificationManagerIcons = {
  order: 'order',
  chat: 'chat',
  promo: 'promo',
  system: 'system',
  info: 'info',
  warning: 'warning',
  success: 'success',
  error: 'error',
  bell: 'bell',
} as const;

export const NotificationManagerErrorCodes = {
  invalidJson: 'invalid_json',
  payloadNotObject: 'payload_not_object',
  payloadTooLarge: 'payload_too_large',
  missingRequired: 'missing_required',
  invalidType: 'invalid_type',
  emptyValue: 'empty_value',
  invalidFormat: 'invalid_format',
  tooLong: 'too_long',
  unsupportedSchemaVersion: 'unsupported_schema_version',
  payloadExpired: 'payload_expired',
} as const;

export const NotificationManagerWarningCodes = {
  schemaVersionDefaulted: 'schema_version_defaulted',
  unknownField: 'unknown_field',
  droppedInvalidField: 'dropped_invalid_field',
  coercedToString: 'coerced_to_string',
  tooManyEntries: 'too_many_entries',
  actionsTruncated: 'actions_truncated',
  droppedDuplicateAction: 'dropped_duplicate_action',
  payloadCloseToFcmLimit: 'payload_close_to_fcm_limit',
  payloadDerivedFromFcm: 'payload_derived_from_fcm',
} as const;

export const NotificationManagerFcmKeys = {
  payload: 'notification_manager_payload',
  id: 'notification_manager_id',
  type: 'notification_manager_type',
} as const;

export const NOTIFICATION_MANAGER_DEFAULT_CHANNEL_ID = 'notification_manager_default';

/** Deep-link schemes that are never allowed, regardless of configuration. */
export const ALWAYS_REJECTED_LINK_SCHEMES = ['javascript', 'data', 'file', 'vbscript', 'blob', 'about'] as const;

/** UTF-8 byte length without relying on Node's Buffer (safe in React Native). */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
