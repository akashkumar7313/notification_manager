import { type NotifyPayload } from 'notification-manager-protocol';
import { NotificationManagerAudioController } from './audio';
import { NotificationManagerEventBus, type NotificationManagerEventListener } from './events';
import { NotificationManagerFIAM } from './fiam';
import { NotificationManagerInAppController } from './inAppController';
import { NotificationManagerInboxManager, type NotificationManagerInboxStore } from './inbox';
import { type NotificationManagerNativeBridge } from './native';
import { NotificationManagerNavigationManager, type NotificationManagerNavigationAdapter } from './navigation';
import { type NotificationManagerPushTransport } from './push';
import type { NotificationManagerConfig, NotificationManagerInAppConfig, NotificationManagerNotificationChannel, NotificationManagerPermissionStatus, NotificationManagerPendingLocalNotification, NotificationManagerShowResult } from './types';
export interface NotificationManagerOptions {
    /** Native bridge override (defaults to the React Native native module). */
    bridge?: NotificationManagerNativeBridge;
    /**
     * Push transport override. `undefined` uses Firebase Messaging when
     * `firebaseEnabled` is true; `null` disables remote push entirely.
     */
    transport?: NotificationManagerPushTransport | null;
    /** Inbox persistence override. */
    inboxStore?: NotificationManagerInboxStore;
    /** Injectable clock used for dedup windows, timestamps and expiry. */
    clock?: () => Date;
    /** Timeout for fetching the FCM token during configure. */
    tokenTimeoutMs?: number;
}
export interface NotificationManagerShowOptions {
    /** Force the legacy system display path instead of the custom in-app UI. */
    systemOnly?: boolean;
}
declare function msToIso(value: number | Date): string;
/**
 * NotificationManager SDK entry point for React Native.
 *
 * Apps normally use the shared `notificationManager` instance:
 *
 * ```ts
 * await notificationManager.configure({ appName: 'My app' });
 * notificationManager.on((event) => console.log(event.name));
 * ```
 *
 * Tests and multi-instance setups construct `new NotificationManager({ bridge, transport,
 * inboxStore, clock })`. Each instance must be configured exactly once.
 */
export declare class NotificationManager {
    private static sharedInstance;
    /** Shared SDK instance used by applications. */
    static get shared(): NotificationManager;
    private readonly bridge;
    private readonly customTransport;
    private readonly customInboxStore?;
    private readonly clock;
    private readonly tokenTimeoutMs;
    private readonly bus;
    private readonly fiamController;
    private configValue;
    private rawConfig;
    private options;
    private dedup;
    private inboxManager;
    private navigationManager;
    private inAppController;
    private audioController;
    private readonly pendingAdapters;
    private readonly cleanups;
    private readonly recentTaps;
    private transportInstance;
    private fiamBackend;
    private configured;
    private disposed;
    private transportReady;
    private tokenValue;
    private permissionValue;
    private static readonly TAP_DISMISS_WINDOW_MS;
    constructor(options?: NotificationManagerOptions);
    get isConfigured(): boolean;
    get config(): NotificationManagerConfig;
    get events(): NotificationManagerEventBus;
    /** Subscribe to every SDK event. Returns an unsubscribe function. */
    on(listener: NotificationManagerEventListener): () => void;
    get inbox(): NotificationManagerInboxManager;
    get navigation(): NotificationManagerNavigationManager;
    get inApp(): NotificationManagerInAppController;
    get audio(): NotificationManagerAudioController;
    get fiam(): NotificationManagerFIAM;
    /** Current FCM registration token, when a push transport is available. */
    get deviceToken(): string | null;
    get permissionStatus(): NotificationManagerPermissionStatus;
    /** Whether the push transport initialised successfully. */
    get pushAvailable(): boolean;
    /**
     * Initialises the SDK: native engines, inbox persistence, cold-start
     * notification, push transport and Firebase In-App Messaging. Never throws
     * for native/Firebase failures; those are reported as
     * `notification_delivery_error` events and local features stay available.
     */
    configure(config?: NotificationManagerConfig): Promise<void>;
    private withTimeout;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    private platformPermission;
    /** Reads the current permission status from the OS. */
    getPermissionStatus(): Promise<NotificationManagerPermissionStatus>;
    /** Opens the OS notification settings for this app. */
    openNotificationSettings(): Promise<boolean>;
    /**
     * Shows a local notification immediately through the native engine. The
     * engine deduplicates unscheduled notifications with the same payload id
     * within the dedup window. Never throws.
     */
    showLocalNotification(payload: NotifyPayload, _options?: NotificationManagerShowOptions): Promise<NotificationManagerShowResult>;
    /**
     * Schedules a local notification for the absolute instant `when`.
     * Scheduling the same payload id again replaces the pending notification.
     */
    scheduleLocalNotification(payload: NotifyPayload, when: Date | number | string): Promise<boolean>;
    /** Cancels a pending scheduled notification with `id`. */
    cancelLocalNotification(id: string): Promise<boolean>;
    /** Cancels every pending local notification and displayed one. */
    cancelAllLocalNotifications(): Promise<boolean>;
    /** Lists pending scheduled notifications, sorted by delivery time. */
    getPendingLocalNotifications(): Promise<NotificationManagerPendingLocalNotification[]>;
    createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<boolean>;
    deleteNotificationChannel(id: string): Promise<boolean>;
    getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]>;
    setBadgeCount(count: number): Promise<boolean>;
    getBadgeCount(): Promise<number>;
    addNavigationAdapter(adapter: NotificationManagerNavigationAdapter): void;
    removeNavigationAdapter(adapter: NotificationManagerNavigationAdapter): void;
    private subscribeTransport;
    private parseRemote;
    private handleForegroundMessage;
    private showForegroundSystemNotification;
    private handleRemoteOpen;
    private handleNativeEvent;
    /** Shared click pipeline for local taps, remote opens and in-app clicks. */
    private processClick;
    private navigationTarget;
    private recordTap;
    private wasTappedRecently;
    private assertConfigured;
    private require;
    private validatePayload;
    private emitDeliveryError;
    /** Releases subscriptions, controllers and resources. */
    dispose(): Promise<void>;
}
export type { NotificationManagerInAppConfig };
export { msToIso };
