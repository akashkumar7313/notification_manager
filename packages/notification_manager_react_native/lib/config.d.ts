import type { NotificationManagerConfig, NotificationManagerInAppConfig, NotificationManagerInboxSync, ResolvedInAppConfig, ResolvedInAppTheme, ResolvedNotificationManagerConfig } from './types';
export declare const DEFAULT_IN_APP_THEME: ResolvedInAppTheme;
export declare function resolveInAppConfig(config?: NotificationManagerInAppConfig): ResolvedInAppConfig;
export declare function resolveConfig(config?: NotificationManagerConfig): ResolvedNotificationManagerConfig;
/** Map sent to the native engines through `initialize`. */
export declare function toNativeConfig(config: ResolvedNotificationManagerConfig): Record<string, unknown>;
export type { NotificationManagerInboxSync };
