/** Canonical NotificationManager event names (identical in Flutter, React Native, Kotlin and Swift). */
export const NotificationManagerEventNames = {
  sdkInitialized: 'sdk_initialized',
  tokenGenerated: 'token_generated',
  tokenRefreshed: 'token_refreshed',
  permissionGranted: 'permission_granted',
  permissionDenied: 'permission_denied',
  notificationReceived: 'notification_received',
  notificationDisplayed: 'notification_displayed',
  notificationClicked: 'notification_clicked',
  notificationOpened: 'notification_opened',
  notificationDismissed: 'notification_dismissed',
  notificationActionClicked: 'notification_action_clicked',
  notificationDeliveryError: 'notification_delivery_error',
  notificationScheduled: 'notification_scheduled',
  notificationScheduleCanceled: 'notification_schedule_canceled',
  notificationRead: 'notification_read',
  notificationDeleted: 'notification_deleted',
  inboxCleared: 'inbox_cleared',
  inboxUpdated: 'inbox_updated',
  inboxSynced: 'inbox_synced',
  inboxSyncFailed: 'inbox_sync_failed',
  inAppMessageImpression: 'inapp_message_impression',
  inAppMessageClicked: 'inapp_message_clicked',
  inAppMessageDismissed: 'inapp_message_dismissed',
  inAppMessageDisplayError: 'inapp_message_display_error',
  fiamTriggerSent: 'fiam_trigger_sent',
  navigationQueued: 'navigation_queued',
  navigationCompleted: 'navigation_completed',
  navigationFailed: 'navigation_failed',
  audioPlaybackStateChanged: 'audio_playback_state_changed',
  audioPlaybackError: 'audio_playback_error',
} as const;

export type NotificationManagerEventName = (typeof NotificationManagerEventNames)[keyof typeof NotificationManagerEventNames];

/** How reliably an event can be measured on the device. */
export const NotificationManagerEventReliability = {
  /** Measured locally by the SDK (inbox state, permission result, ...). */
  onDevice: 'on_device',
  /** Observed only when the OS/Firebase invokes the app (taps, OS display). */
  osDependent: 'os_dependent',
  /** Exists only inside Firebase In-App Messaging / Firebase Analytics. */
  firebaseConsoleOnly: 'firebase_console_only',
  /** Requires the developer's backend (e.g. confirmed delivery to a device). */
  backendRequired: 'backend_required',
} as const;

const RELIABILITY: Record<string, string> = {
  [NotificationManagerEventNames.sdkInitialized]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.tokenGenerated]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.tokenRefreshed]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.permissionGranted]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.permissionDenied]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.notificationReceived]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationDisplayed]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationClicked]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationOpened]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationDismissed]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationActionClicked]: NotificationManagerEventReliability.osDependent,
  [NotificationManagerEventNames.notificationDeliveryError]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.notificationScheduled]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.notificationScheduleCanceled]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.notificationRead]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.notificationDeleted]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inboxCleared]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inboxUpdated]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inboxSynced]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inboxSyncFailed]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inAppMessageImpression]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inAppMessageClicked]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inAppMessageDismissed]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.inAppMessageDisplayError]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.fiamTriggerSent]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.navigationQueued]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.navigationCompleted]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.navigationFailed]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.audioPlaybackStateChanged]: NotificationManagerEventReliability.onDevice,
  [NotificationManagerEventNames.audioPlaybackError]: NotificationManagerEventReliability.onDevice,
};

export function eventReliability(eventName: string): string {
  return RELIABILITY[eventName] ?? NotificationManagerEventReliability.onDevice;
}

/** A single analytics/event envelope emitted by NotificationManager. */
export interface NotificationManagerEvent {
  id: string;
  name: string;
  /** UTC ISO-8601 timestamp. */
  timestamp: string;
  notification_id?: string;
  /** Flat primitive attributes only (string, number, boolean). */
  attributes: Record<string, string | number | boolean>;
  /** Emitting layer: `sdk`, `native`, `fcm`, `fiam` or `custom`. */
  source: string;
}

let eventCounter = 0;

export interface CreateEventInput {
  name: string;
  notificationId?: string;
  attributes?: Record<string, string | number | boolean>;
  source?: string;
  timestamp?: Date | string;
  id?: string;
}

/** Creates an event envelope with a locally unique id and UTC timestamp. */
export function createEvent(input: CreateEventInput): NotificationManagerEvent {
  const date = input.timestamp === undefined ? new Date() : new Date(input.timestamp);
  eventCounter = (eventCounter + 1) % 1_000_000;
  const event: NotificationManagerEvent = {
    id: input.id ?? `evt_${date.getTime()}_${eventCounter}`,
    name: input.name,
    timestamp: date.toISOString(),
    attributes: { ...(input.attributes ?? {}) },
    source: input.source ?? 'sdk',
  };
  if (input.notificationId !== undefined) event.notification_id = input.notificationId;
  return event;
}

/** Reconstructs an event envelope from a serialized map. */
export function eventFromMap(map: Record<string, unknown>): NotificationManagerEvent {
  const attributes: Record<string, string | number | boolean> = {};
  if (map.attributes && typeof map.attributes === 'object' && !Array.isArray(map.attributes)) {
    for (const [key, value] of Object.entries(map.attributes as Record<string, unknown>)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        attributes[key] = value;
      }
    }
  }
  const event: NotificationManagerEvent = {
    id: typeof map.id === 'string' ? map.id : '',
    name: typeof map.name === 'string' ? map.name : '',
    timestamp: new Date(typeof map.timestamp === 'string' ? map.timestamp : 0).toISOString(),
    attributes,
    source: typeof map.source === 'string' ? map.source : 'sdk',
  };
  if (typeof map.notification_id === 'string') event.notification_id = map.notification_id;
  return event;
}
