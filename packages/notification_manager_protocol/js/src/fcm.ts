import {
  NOTIFICATION_MANAGER_DEFAULT_CHANNEL_ID,
  NOTIFICATION_MANAGER_SCHEMA_VERSION,
  NotificationManagerPriority,
  NotificationManagerSound,
  NotificationManagerWarningCodes,
  NotificationManagerTypes,
  NotificationManagerFcmKeys,
} from './constants';
import { parsePayload } from './parser';
import type {
  FcmRemoteMessage,
  NotifyNavigation,
  NotifyParseResult,
  NotifyPayload,
  NotifyProtocolOptions,
  NotificationManagerIssue,
} from './types';

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstString(values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return undefined;
}

function nestedString(mapValue: unknown, field: string): string | undefined {
  if (!isPlainObject(mapValue)) return undefined;
  const child = mapValue[field];
  return typeof child === 'string' ? child : undefined;
}

function toIsoString(sentTime: unknown): string | undefined {
  if (typeof sentTime === 'number' && Number.isFinite(sentTime) && sentTime > 0) {
    const date = new Date(sentTime);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  if (typeof sentTime === 'string' && sentTime.length > 0) return sentTime;
  return undefined;
}

/**
 * Builds a payload from an incoming FCM message map.
 *
 * Accepts the shape returned by React Native Firebase's `RemoteMessage` and
 * Flutter's `RemoteMessage.toMap()` (`data`, `notification`, `messageId`,
 * `sentTime` as epoch milliseconds). When `data.notification_manager_payload` exists it is
 * the single source of truth; otherwise a payload is derived from the
 * notification fields and `data` and a `payload_derived_from_fcm` warning is
 * added.
 */
export function payloadFromFcm(
  remote: FcmRemoteMessage | PlainObject,
  options: NotifyProtocolOptions & { now?: Date | string | number; checkExpiry?: boolean } = {},
): NotifyParseResult {
  const remoteMap = remote as PlainObject;
  const data = isPlainObject(remoteMap.data) ? remoteMap.data : {};
  const embedded = data[NotificationManagerFcmKeys.payload];
  if (embedded !== null && embedded !== undefined) {
    return parsePayload(embedded, options);
  }

  const notif = isPlainObject(remoteMap.notification) ? remoteMap.notification : {};

  const id = firstString([data[NotificationManagerFcmKeys.id], data['id'], remoteMap.messageId]);
  const type = firstString([data[NotificationManagerFcmKeys.type], data['type']]) ?? NotificationManagerTypes.system;
  const title = firstString([notif.title, data['title']]);
  const body = firstString([notif.body, data['body']]);
  const image = firstString([
    nestedString(notif.android, 'imageUrl'),
    nestedString(notif.apple, 'imageUrl'),
    nestedString(notif.ios, 'imageUrl'),
    notif.imageUrl,
    data['image'],
  ]);
  const route = firstString([data['route'], data['notification_manager_route']]);
  const deepLink = firstString([data['deep_link'], data['notification_manager_deep_link']]);

  const derivedData: PlainObject = {};
  for (const key of Object.keys(data)) {
    if (key !== NotificationManagerFcmKeys.payload) derivedData[key] = data[key];
  }

  const raw: PlainObject = {
    schema_version: NOTIFICATION_MANAGER_SCHEMA_VERSION,
    type,
    data: derivedData,
  };
  if (id !== undefined) raw.id = id;
  if (title !== undefined) raw.title = title;
  if (body !== undefined) raw.body = body;
  if (image !== undefined) raw.image = image;
  if (route !== undefined || deepLink !== undefined) {
    const navigation: PlainObject = {};
    if (route !== undefined) navigation.route = route;
    if (deepLink !== undefined) navigation.deep_link = deepLink;
    raw.navigation = navigation;
  }
  const sentAt = toIsoString(remoteMap.sentTime);
  if (sentAt !== undefined) raw.created_at = sentAt;

  const result = parsePayload(raw, options);
  const derivedWarning: NotificationManagerIssue = {
    code: NotificationManagerWarningCodes.payloadDerivedFromFcm,
    path: '$',
    message: 'data.notification_manager_payload was absent; payload derived from FCM fields',
  };
  return {
    payload: result.payload,
    valid: result.valid,
    errors: result.errors,
    warnings: [...result.warnings, derivedWarning],
  };
}

/**
 * Converts a normalised payload into an FCM HTTP v1 `message` object (without
 * `token` unless one is provided).
 *
 * `iosCategory` is forwarded to `aps.category` only when supplied; dynamic
 * action buttons on OS-displayed notifications require a category registered
 * ahead of time by the app.
 */
export function toFcmMessage(
  payload: NotifyPayload,
  options: {
    token?: string;
    channelId?: string;
    iosCategory?: string;
    androidIcon?: string;
  } = {},
): Record<string, unknown> {
  const compactPayload = JSON.stringify(payload);
  const image = payload.image;

  const androidNotification: Record<string, unknown> = {
    channel_id: options.channelId ?? payload.channel ?? NOTIFICATION_MANAGER_DEFAULT_CHANNEL_ID,
    tag: payload.tag ?? payload.id,
  };
  if (image !== undefined) androidNotification.image = image;
  if (options.androidIcon !== undefined) androidNotification.icon = options.androidIcon;
  if (payload.badge !== undefined) androidNotification.notification_count = payload.badge;

  const aps: Record<string, unknown> = {
    alert: { title: payload.title, body: payload.body },
  };
  if (payload.badge !== undefined) aps.badge = payload.badge;
  if (payload.sound !== NotificationManagerSound.none) aps.sound = payload.sound;
  if (payload.group !== undefined) aps['thread-id'] = payload.group;
  if (options.iosCategory !== undefined) aps.category = options.iosCategory;
  if (image !== undefined) aps['mutable-content'] = 1;

  const apns: Record<string, unknown> = {
    headers: { 'apns-priority': '10', 'apns-push-type': 'alert' },
    payload: { aps },
  };
  if (image !== undefined) apns.fcm_options = { image };

  const message: Record<string, unknown> = {};
  if (options.token !== undefined) message.token = options.token;
  message.notification = { title: payload.title, body: payload.body };
  message.data = {
    [NotificationManagerFcmKeys.payload]: compactPayload,
    [NotificationManagerFcmKeys.id]: payload.id,
    [NotificationManagerFcmKeys.type]: payload.type,
  };
  message.android = {
    priority: payload.priority === NotificationManagerPriority.all[0] ? 'HIGH' : 'NORMAL',
    notification: androidNotification,
  };
  message.apns = apns;
  return message;
}

/** Convenience helper for building a navigation target without undefined keys. */
export function makeNavigation(target: {
  route?: string;
  params?: Record<string, string>;
  deepLink?: string;
}): NotifyNavigation {
  const nav: NotifyNavigation =
    target.route !== undefined
      ? { route: target.route, params: { ...(target.params ?? {}) } }
      : { params: { ...(target.params ?? {}) } };
  if (target.deepLink !== undefined) nav.deep_link = target.deepLink;
  return nav;
}
