import type { NotifyAction, NotifyInAppOptions, NotifyInboxItem, NotifyNavigation, NotifyPayload, NotificationManagerIssue, NotificationManagerPriorityValue, NotificationManagerStyle } from 'notification-manager-protocol';
export type { NotifyAction, NotifyInAppOptions, NotifyInboxItem, NotifyNavigation, NotifyPayload, NotificationManagerIssue, NotificationManagerPriorityValue, NotificationManagerStyle, };
export type NotificationManagerPermissionStatus = 'granted' | 'denied' | 'not_determined' | 'provisional';
export type NotificationManagerChannelImportance = 'min' | 'low' | 'default' | 'high';
export interface NotificationManagerNotificationChannel {
    id: string;
    name: string;
    description?: string;
    importance?: NotificationManagerChannelImportance;
    sound?: string;
    vibration?: boolean;
    lights?: boolean;
    badge?: boolean;
}
export interface NotificationManagerShowResult {
    displayed: boolean;
    deduped: boolean;
    notificationId?: string;
    error?: string;
}
export interface NotificationManagerPendingLocalNotification {
    payload: NotifyPayload;
    scheduledAt: Date;
}
export interface NotificationManagerEventAttributes {
    [key: string]: string | number | boolean | null | undefined;
}
/** Native event forwarding contract implemented by the platform bridge. */
export interface NotificationManagerNativeEvent {
    type: string;
    [key: string]: unknown;
}
export type NotificationManagerInAppAnimationType = 'none' | 'fade' | 'slide' | 'scale';
export interface NotificationManagerInAppAnimationConfig {
    type?: NotificationManagerInAppAnimationType;
    durationMs?: number;
}
/** Visual theme for the built-in React Native in-app styles. */
export interface NotificationManagerInAppTheme {
    backgroundColor?: string;
    secondaryBackgroundColor?: string;
    accentColor?: string;
    onAccentColor?: string;
    textColor?: string;
    secondaryTextColor?: string;
    closeButtonColor?: string;
    destructiveColor?: string;
    successColor?: string;
    warningColor?: string;
    borderColor?: string;
    barrierColor?: string;
    borderRadius?: number;
    elevation?: number;
    margin?: number;
    maxWidth?: number;
    fontFamily?: string;
    titleFontSize?: number;
    bodyFontSize?: number;
    actionFontSize?: number;
    imageHeight?: number;
    closeIconSize?: number;
    actionSpacing?: number;
}
export type ResolvedInAppTheme = Required<Omit<NotificationManagerInAppTheme, 'fontFamily'>> & {
    fontFamily?: string;
};
export interface NotificationManagerInAppConfig {
    enabled?: boolean;
    maxQueue?: number;
    defaultPosition?: 'top' | 'bottom';
    defaultDurationMs?: number;
    defaultDismissible?: boolean;
    animation?: NotificationManagerInAppAnimationConfig;
    theme?: NotificationManagerInAppTheme;
    pauseWhenBackgrounded?: boolean;
}
export interface NotificationManagerNavigationConfig {
    fallbackRoute?: string;
    fallbackParams?: Record<string, string>;
    maxPending?: number;
}
export interface NotificationManagerInboxConfig {
    enabled?: boolean;
    maxItems?: number;
    storageKey?: string;
    sync?: NotificationManagerInboxSync;
}
export interface NotificationManagerAudioConfig {
    enabled?: boolean;
    allowInsecureUrls?: boolean;
    maxCacheBytes?: number;
    maxFileBytes?: number;
}
export interface NotificationManagerFIAMConfig {
    enabled?: boolean;
}
export interface NotificationManagerConfig {
    appName?: string;
    /** Initialise Firebase and enable remote push/FIAM. Local features work regardless. */
    firebaseEnabled?: boolean;
    autoRequestPermission?: boolean;
    allowInsecureUrls?: boolean;
    allowedLinkSchemes?: string[];
    defaultChannelId?: string;
    defaultChannelName?: string;
    defaultChannelDescription?: string;
    channels?: NotificationManagerNotificationChannel[];
    defaultIcon?: string;
    notificationColor?: string | null;
    dedupWindowMs?: number;
    showSystemNotificationInForeground?: boolean;
    inApp?: NotificationManagerInAppConfig;
    navigation?: NotificationManagerNavigationConfig;
    inbox?: NotificationManagerInboxConfig;
    audio?: NotificationManagerAudioConfig;
    fiam?: NotificationManagerFIAMConfig;
    onEvent?: (event: import('notification-manager-protocol').NotificationManagerEvent) => void;
}
export interface ResolvedInAppConfig {
    enabled: boolean;
    maxQueue: number;
    defaultPosition: 'top' | 'bottom';
    defaultDurationMs: number;
    defaultDismissible: boolean;
    animation: Required<NotificationManagerInAppAnimationConfig>;
    theme: ResolvedInAppTheme;
    pauseWhenBackgrounded: boolean;
}
export interface ResolvedNotificationManagerConfig {
    appName: string;
    firebaseEnabled: boolean;
    autoRequestPermission: boolean;
    allowInsecureUrls: boolean;
    allowedLinkSchemes: string[];
    defaultChannelId: string;
    defaultChannelName: string;
    defaultChannelDescription: string;
    channels: NotificationManagerNotificationChannel[];
    defaultIcon: string;
    notificationColor: string | null;
    dedupWindowMs: number;
    showSystemNotificationInForeground: boolean;
    inApp: ResolvedInAppConfig;
    navigation: {
        fallbackRoute?: string;
        fallbackParams: Record<string, string>;
        maxPending: number;
    };
    inbox: {
        enabled: boolean;
        maxItems: number;
        storageKey: string;
        sync?: NotificationManagerInboxSync;
    };
    audio: {
        enabled: boolean;
        allowInsecureUrls: boolean;
        maxCacheBytes: number;
        maxFileBytes: number;
    };
    fiam: {
        enabled: boolean;
    };
    onEvent?: (event: import('notification-manager-protocol').NotificationManagerEvent) => void;
}
/** Inbox sync contract; implement against your own backend. */
export interface NotificationManagerInboxStateChange {
    id: string;
    read?: boolean;
    deleted?: boolean;
    updatedAt: string;
}
export interface NotificationManagerInboxSyncRequest {
    items: NotifyInboxItem[];
    changes: NotificationManagerInboxStateChange[];
    since?: string;
}
export interface NotificationManagerInboxSyncResult {
    items?: NotifyInboxItem[];
    changes?: NotificationManagerInboxStateChange[];
    syncedAt?: string;
}
export interface NotificationManagerInboxSync {
    sync(request: NotificationManagerInboxSyncRequest): Promise<NotificationManagerInboxSyncResult>;
}
export interface NotificationManagerKeyValueStorage {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
}
export type NotificationManagerInboxSourceValue = 'fcm' | 'background' | 'local' | 'manual' | 'sync';
export interface NotificationManagerAudioRequest {
    id: string;
    url: string;
    title?: string;
    artist?: string;
    album?: string;
    artworkUrl?: string;
    loop?: boolean;
}
export type NotificationManagerAudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped' | 'completed' | 'error';
export interface NotificationManagerAudioPlaybackState {
    status: NotificationManagerAudioStatus;
    audioId?: string;
    url?: string;
    title?: string;
    artist?: string;
    artworkUrl?: string;
    positionMs: number;
    durationMs: number;
    errorCode?: string;
    errorMessage?: string;
}
