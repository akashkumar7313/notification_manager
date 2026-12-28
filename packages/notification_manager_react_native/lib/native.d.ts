import type { NotificationManagerAudioPlaybackState, NotificationManagerNativeEvent, NotificationManagerNotificationChannel, NotificationManagerPermissionStatus, NotificationManagerShowResult } from './types';
export type { NotificationManagerNativeEvent } from './types';
export declare const NOTIFICATION_MANAGER_METHOD_CHANNEL = "NotificationManagerNative";
/** Error thrown when the native engine reports a failure. */
export declare class NotificationManagerNativeError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/** Raw bridge contract between the JS SDK and the native Android/iOS engines. */
export interface NotificationManagerNativeBridge {
    initialize(config: Record<string, unknown>): Promise<void>;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    getPermissionStatus(): Promise<NotificationManagerPermissionStatus>;
    openNotificationSettings(): Promise<void>;
    showLocalNotification(request: Record<string, unknown>): Promise<NotificationManagerShowResult>;
    scheduleLocalNotification(request: Record<string, unknown>): Promise<void>;
    cancelLocalNotification(id: string): Promise<void>;
    cancelAllLocalNotifications(): Promise<void>;
    getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>>;
    createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<void>;
    deleteNotificationChannel(id: string): Promise<void>;
    getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]>;
    setBadgeCount(count: number): Promise<void>;
    getBadgeCount(): Promise<number>;
    getInitialNotification(): Promise<Record<string, unknown> | null>;
    audioPlay(request: Record<string, unknown>): Promise<NotificationManagerAudioPlaybackState>;
    audioPause(): Promise<NotificationManagerAudioPlaybackState>;
    audioResume(): Promise<NotificationManagerAudioPlaybackState>;
    audioStop(): Promise<NotificationManagerAudioPlaybackState>;
    audioSeek(positionMs: number): Promise<NotificationManagerAudioPlaybackState>;
    audioGetState(): Promise<NotificationManagerAudioPlaybackState>;
    addListener(listener: (event: NotificationManagerNativeEvent) => void): () => void;
}
type NativeModuleShape = {
    initialize(config: Record<string, unknown>): Promise<void>;
    requestPermission(): Promise<string>;
    getPermissionStatus(): Promise<string>;
    openNotificationSettings(): Promise<void>;
    showLocalNotification(request: Record<string, unknown>): Promise<Record<string, unknown>>;
    scheduleLocalNotification(request: Record<string, unknown>): Promise<void>;
    cancelLocalNotification(id: string): Promise<void>;
    cancelAllLocalNotifications(): Promise<void>;
    getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>>;
    createNotificationChannel(channel: Record<string, unknown>): Promise<void>;
    deleteNotificationChannel(id: string): Promise<void>;
    getNotificationChannels(): Promise<Array<Record<string, unknown>>>;
    setBadgeCount(count: number): Promise<void>;
    getBadgeCount(): Promise<number>;
    getInitialNotification(): Promise<Record<string, unknown> | null>;
    audioPlay(request: Record<string, unknown>): Promise<Record<string, unknown>>;
    audioPause(): Promise<Record<string, unknown>>;
    audioResume(): Promise<Record<string, unknown>>;
    audioStop(): Promise<Record<string, unknown>>;
    audioSeek(positionMs: number): Promise<Record<string, unknown>>;
    audioGetState(): Promise<Record<string, unknown>>;
    addListener(eventName: string): void;
    removeListeners(count: number): void;
};
/**
 * Default bridge backed by NativeModules.NotificationManagerNative. When the native module
 * is missing (Expo Go, unit tests without mocks, web) every call rejects with
 * NotificationManagerNativeError('native_module_unavailable'); the SDK catches native
 * errors and emits `notification_delivery_error` instead of crashing.
 */
export declare class ReactNativeNativeBridge implements NotificationManagerNativeBridge {
    private readonly module;
    private readonly emitter;
    constructor(nativeModule?: NativeModuleShape | null);
    private requireModule;
    private call;
    initialize(config: Record<string, unknown>): Promise<void>;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    getPermissionStatus(): Promise<NotificationManagerPermissionStatus>;
    openNotificationSettings(): Promise<void>;
    showLocalNotification(request: Record<string, unknown>): Promise<NotificationManagerShowResult>;
    scheduleLocalNotification(request: Record<string, unknown>): Promise<void>;
    cancelLocalNotification(id: string): Promise<void>;
    cancelAllLocalNotifications(): Promise<void>;
    getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>>;
    createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<void>;
    deleteNotificationChannel(id: string): Promise<void>;
    getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]>;
    setBadgeCount(count: number): Promise<void>;
    getBadgeCount(): Promise<number>;
    getInitialNotification(): Promise<Record<string, unknown> | null>;
    audioPlay(request: Record<string, unknown>): Promise<NotificationManagerAudioPlaybackState>;
    audioPause(): Promise<NotificationManagerAudioPlaybackState>;
    audioResume(): Promise<NotificationManagerAudioPlaybackState>;
    audioStop(): Promise<NotificationManagerAudioPlaybackState>;
    audioSeek(positionMs: number): Promise<NotificationManagerAudioPlaybackState>;
    audioGetState(): Promise<NotificationManagerAudioPlaybackState>;
    addListener(listener: (event: NotificationManagerNativeEvent) => void): () => void;
}
/** In-memory bridge for tests and demo fallback on unsupported platforms. */
export declare class InMemoryNativeBridge implements NotificationManagerNativeBridge {
    config: Record<string, unknown>;
    calls: Array<{
        method: string;
        args: unknown[];
    }>;
    eventListeners: Set<(event: NotificationManagerNativeEvent) => void>;
    initialNotification: Record<string, unknown> | null;
    permission: NotificationManagerPermissionStatus;
    displayed: Map<string, NotificationManagerPendingNotificationRecord>;
    channels: Map<string, NotificationManagerNotificationChannel>;
    badge: number;
    audioState: NotificationManagerAudioPlaybackState;
    private recorded;
    private record;
    initialize(config: Record<string, unknown>): Promise<void>;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    getPermissionStatus(): Promise<NotificationManagerPermissionStatus>;
    openNotificationSettings(): Promise<void>;
    private display;
    showLocalNotification(request: Record<string, unknown>): Promise<NotificationManagerShowResult>;
    scheduleLocalNotification(request: Record<string, unknown>): Promise<void>;
    cancelLocalNotification(id: string): Promise<void>;
    cancelAllLocalNotifications(): Promise<void>;
    getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>>;
    createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<void>;
    deleteNotificationChannel(id: string): Promise<void>;
    getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]>;
    setBadgeCount(count: number): Promise<void>;
    getBadgeCount(): Promise<number>;
    getInitialNotification(): Promise<Record<string, unknown> | null>;
    audioPlay(request: Record<string, unknown>): Promise<NotificationManagerAudioPlaybackState>;
    audioPause(): Promise<NotificationManagerAudioPlaybackState>;
    audioResume(): Promise<NotificationManagerAudioPlaybackState>;
    audioStop(): Promise<NotificationManagerAudioPlaybackState>;
    audioSeek(positionMs: number): Promise<NotificationManagerAudioPlaybackState>;
    audioGetState(): Promise<NotificationManagerAudioPlaybackState>;
    addListener(listener: (event: NotificationManagerNativeEvent) => void): () => void;
    emitEvent(event: NotificationManagerNativeEvent): void;
}
export interface NotificationManagerPendingNotificationRecord {
    payload: Record<string, unknown>;
    at: number;
    scheduled?: boolean;
}
