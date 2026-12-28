import type { FcmRemoteMessage } from 'notification-manager-protocol';
import type { NotificationManagerPermissionStatus } from './types';
/** Error raised by a push transport, tagged with the lifecycle stage. */
export declare class NotificationManagerTransportError extends Error {
    readonly stage: string;
    readonly code: string;
    constructor(stage: string, code: string, message?: string);
}
export interface NotificationManagerUnsubscribe {
    (): void;
}
/**
 * Transport abstraction for remote push. The default implementation is
 * [FirebaseMessagingTransport] (optional peer dependencies); apps with another
 * provider can pass a custom transport to `new NotificationManager({ transport })`.
 */
export interface NotificationManagerPushTransport {
    initialize(): Promise<void>;
    getToken(): Promise<string | null>;
    onTokenRefresh(listener: (token: string) => void): NotificationManagerUnsubscribe;
    /** Returns an unsubscribe function. */
    onMessage(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    onMessageOpenedApp(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    getInitialMessage(): Promise<FcmRemoteMessage | null>;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    dispose(): Promise<void> | void;
}
type MessagingModule = {
    getMessaging(app?: unknown): unknown;
    getToken(messaging: unknown): Promise<string>;
    onTokenRefresh(messaging: unknown, listener: (token: string) => void): NotificationManagerUnsubscribe;
    onMessage(messaging: unknown, listener: (message: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    onNotificationOpenedApp(messaging: unknown, listener: (message: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    getInitialNotification(messaging: unknown): Promise<FcmRemoteMessage | null>;
    requestPermission(messaging: unknown): Promise<{
        authorizationStatus: number;
    }>;
    hasPermission(messaging: unknown): Promise<number>;
    AuthorizationStatus: {
        NOT_DETERMINED: number;
        DENIED: number;
        AUTHORIZED: number;
        PROVISIONAL: number;
        EPHEMERAL: number;
    };
};
/**
 * Default push transport backed by `@react-native-firebase/messaging`.
 *
 * Both `@react-native-firebase/app` and `@react-native-firebase/messaging`
 * are optional peer dependencies. The transport reports missing packages or
 * missing native configuration as [NotificationManagerTransportError] values so the SDK
 * keeps working for local notifications, in-app UI, inbox and audio.
 */
export declare class FirebaseMessagingTransport implements NotificationManagerPushTransport {
    private readonly options;
    private messaging;
    private module;
    private unsubscribers;
    /** `options.module` is a test seam for injecting a messaging module. */
    constructor(options?: {
        module?: MessagingModule;
        app?: unknown;
    });
    initialize(): Promise<void>;
    private requireMessaging;
    getToken(): Promise<string | null>;
    onTokenRefresh(listener: (token: string) => void): NotificationManagerUnsubscribe;
    onMessage(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    onMessageOpenedApp(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe;
    getInitialMessage(): Promise<FcmRemoteMessage | null>;
    requestPermission(): Promise<NotificationManagerPermissionStatus>;
    getPermissionStatus(): Promise<NotificationManagerPermissionStatus>;
    private track;
    dispose(): Promise<void>;
}
export type NotificationManagerFIAMEventType = 'impression' | 'clicked' | 'dismissed' | 'display_error';
export interface NotificationManagerFIAMEvent {
    type: NotificationManagerFIAMEventType;
    campaignId: string;
    campaignName?: string;
    isTestMessage?: boolean;
    actionUrl?: string;
    dismissType?: string;
    errorMessage?: string;
}
/**
 * Backend contract for FIAM. React Native Firebase v27 exposes only
 * suppression / auto-data-collection / contextual trigger APIs and does NOT
 * expose FIAM lifecycle callbacks, so the default RN backend can never emit
 * impression/click/dismiss events. A custom backend may implement `events`
 * with native callbacks if the app adds them.
 */
export interface NotificationManagerFIAMBackend {
    events?: (listener: (event: NotificationManagerFIAMEvent) => void) => NotificationManagerUnsubscribe;
    triggerEvent(eventName: string): Promise<void>;
    setMessagesSuppressed(suppressed: boolean): Promise<void>;
    setAutomaticDataCollectionEnabled(enabled: boolean): Promise<void>;
    dispose(): Promise<void> | void;
}
export declare class FirebaseFIAMBackend implements NotificationManagerFIAMBackend {
    private fiam;
    private module;
    initialize(): Promise<void>;
    private requireFiam;
    triggerEvent(eventName: string): Promise<void>;
    setMessagesSuppressed(suppressed: boolean): Promise<void>;
    setAutomaticDataCollectionEnabled(enabled: boolean): Promise<void>;
    dispose(): void;
}
export type { NotificationManagerPermissionStatus };
