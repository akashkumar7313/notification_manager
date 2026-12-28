export * from './types';
export { NotificationManagerEventNames } from 'notification-manager-protocol';
export type { NotificationManagerEvent } from 'notification-manager-protocol';
export {
  DEFAULT_IN_APP_THEME,
  resolveConfig,
  resolveInAppConfig,
  toNativeConfig,
} from './config';
export { NotificationManagerEventBus, type NotificationManagerEventListener } from './events';
export { NotificationManagerDeduplicator } from './dedup';
export {
  NotificationManagerNativeError,
  ReactNativeNativeBridge,
  InMemoryNativeBridge,
  NOTIFICATION_MANAGER_METHOD_CHANNEL,
  type NotificationManagerNativeBridge,
  type NotificationManagerNativeEvent,
} from './native';
export {
  NotificationManagerInboxManager,
  NotificationManagerMemoryInboxStore,
  NotificationManagerKeyValueInboxStore,
  NotificationManagerAsyncStorageInboxStore,
  createDefaultInboxStore,
  type NotificationManagerInboxStore,
} from './inbox';
export {
  NotificationManagerNavigationManager,
  NotificationManagerReactNavigationAdapter,
  parseNotificationManagerDeepLink,
  isEmptyTarget,
  schemeOf,
  type NotificationManagerNavigationAdapter,
  type NotificationManagerReactNavigationAdapterOptions,
  type NotificationManagerReactNavigationRef,
  type NotificationManagerReactNavigationResolver,
  type NotificationManagerParsedDeepLink,
} from './navigation';
export {
  NotificationManagerAudioController,
  audioProgress,
  isActiveAudioStatus,
  normalizeNativeAudioState,
} from './audio';
export {
  NotificationManagerInAppController,
  normalizeNotificationManagerInAppStyle,
  type NotificationManagerInAppDismissReason,
  type NotificationManagerInAppMessage,
  type NotificationManagerInAppSnapshot,
} from './inAppController';
export {
  NotificationManagerInAppHost,
  useNotificationManagerInApp,
  type NotificationManagerInAppHostProps,
  type NotificationManagerInAppRenderHelpers,
} from './inAppHost';
export { NotificationManagerFIAM } from './fiam';
export {
  FirebaseFIAMBackend,
  FirebaseMessagingTransport,
  NotificationManagerTransportError,
  type NotificationManagerFIAMBackend,
  type NotificationManagerFIAMEvent,
  type NotificationManagerFIAMEventType,
  type NotificationManagerPushTransport,
  type NotificationManagerUnsubscribe,
} from './push';
export { NotificationManager, type NotificationManagerOptions, type NotificationManagerShowOptions } from './notificationManager';
export { msToIso } from './notificationManager';

import { NotificationManager } from './notificationManager';
import { setNotificationManagerSharedResolver } from './inAppHost';

setNotificationManagerSharedResolver(() => NotificationManager.shared);

/**
 * Shared NotificationManager instance. Equivalent to Flutter's `NotificationManager.instance`.
 *
 * ```ts
 * import { notificationManager } from 'notification-manager-react-native';
 * await notificationManager.configure({ appName: 'My app' });
 * ```
 */
export const notificationManager: NotificationManager = NotificationManager.shared;

/** Returns the shared NotificationManager instance (same as `notificationManager` / `NotificationManager.shared`). */
export function getNotificationManager(): NotificationManager {
  return NotificationManager.shared;
}
