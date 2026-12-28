import type {
  NotificationManagerInAppPositionValue,
  NotificationManagerPriorityValue,
  NotificationManagerStyle,
} from './constants';

/** A single validation problem with a stable code and dotted path. */
export interface NotificationManagerIssue {
  code: string;
  path: string;
  message: string;
}

/** Resolved navigation target (all values are strings, FCM-safe). */
export interface NotifyNavigation {
  route?: string;
  params: Record<string, string>;
  deep_link?: string;
}

export interface NotifyAction {
  id: string;
  title: string;
  destructive: boolean;
  navigation?: NotifyNavigation;
}

export interface NotifyInAppOptions {
  enabled?: boolean;
  position?: NotificationManagerInAppPositionValue;
  duration_ms?: number;
  dismissible?: boolean;
}

/** Normalised payload produced by the parser. Optional keys are omitted when absent. */
export interface NotifyPayload {
  schema_version: '1.0';
  id: string;
  type: string;
  title: string;
  body: string;
  image?: string;
  icon?: string;
  navigation?: NotifyNavigation;
  data: Record<string, string>;
  actions: NotifyAction[];
  category: string;
  channel?: string;
  priority: NotificationManagerPriorityValue;
  sound: string;
  vibration: boolean;
  group?: string;
  tag?: string;
  badge?: number;
  style?: NotificationManagerStyle;
  in_app?: NotifyInAppOptions;
  created_at?: string;
  ttl_seconds?: number;
}

export interface NotifyParseResult {
  payload: NotifyPayload | null;
  errors: NotificationManagerIssue[];
  warnings: NotificationManagerIssue[];
  valid: boolean;
}

export interface NotifyProtocolOptions {
  /** Allow http:// URLs (images, deep links, audio). Default false (HTTPS only). */
  allowInsecureUrls?: boolean;
  /** Extra deep-link schemes accepted besides https (e.g. "myapp"). */
  allowedLinkSchemes?: string[];
}

export interface ParsePayloadOptions extends NotifyProtocolOptions {
  /** UTC instant used for expiry checks. */
  now?: Date | string | number;
  /** When true, payloads whose created_at + ttl_seconds elapsed are rejected. */
  checkExpiry?: boolean;
}

/** Loose shape of an incoming FCM message (Flutter RemoteMessage.toMap() or RN RemoteMessage). */
export interface FcmRemoteMessage {
  messageId?: string;
  sentTime?: number | string;
  data?: Record<string, unknown>;
  notification?: {
    title?: string;
    body?: string;
    imageUrl?: string;
    android?: { imageUrl?: string; [key: string]: unknown };
    apple?: { imageUrl?: string; [key: string]: unknown };
    ios?: { imageUrl?: string; [key: string]: unknown };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface NotifyInboxItem {
  id: string;
  payload: NotifyPayload;
  /** UTC ISO-8601 timestamp. */
  received_at: string;
  read: boolean;
  source: string;
}

export const NotificationManagerInboxSource = {
  fcm: 'fcm',
  background: 'background',
  local: 'local',
  manual: 'manual',
  sync: 'sync',
} as const;
