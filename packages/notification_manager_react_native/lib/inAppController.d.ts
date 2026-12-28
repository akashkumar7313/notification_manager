import { type NotifyAction, type NotifyPayload } from 'notification-manager-protocol';
import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerInAppConfig, ResolvedInAppConfig } from './types';
export type NotificationManagerInAppDismissReason = 'user' | 'timeout' | 'tap' | 'action' | 'programmatic';
export interface NotificationManagerInAppMessage {
    entryId: number;
    payload: NotifyPayload;
    style: string;
    position: 'top' | 'bottom';
    durationMs: number;
    dismissible: boolean;
    enqueuedAt: number;
    isModal: boolean;
}
export interface NotificationManagerInAppSnapshot {
    current: NotificationManagerInAppMessage | null;
    pendingCount: number;
    version: number;
    hostAttached: boolean;
}
export declare function normalizeNotificationManagerInAppStyle(style: string | undefined | null): string;
/**
 * Queue + state machine for the custom in-app UI. React hosts subscribe via
 * `subscribe`/`getSnapshot` (compatible with useSyncExternalStore).
 */
export declare class NotificationManagerInAppController {
    private config;
    private readonly pending;
    private current;
    private entryCounter;
    private timer;
    private remainingMillis;
    private timerStartedAt;
    private appResumed;
    private hostCount;
    private disposed;
    private version;
    private snapshot;
    private readonly listeners;
    onTap?: (payload: NotifyPayload) => void;
    onAction?: (payload: NotifyPayload, action: NotifyAction) => void;
    onDismiss?: (payload: NotifyPayload, reason: NotificationManagerInAppDismissReason) => void;
    constructor(options: {
        config?: NotificationManagerInAppConfig;
        events: NotificationManagerEventBus;
        clock?: () => number;
    });
    private readonly events;
    private readonly clock;
    get resolvedConfig(): ResolvedInAppConfig;
    get currentMessage(): NotificationManagerInAppMessage | null;
    get pendingMessages(): NotificationManagerInAppMessage[];
    get pendingCount(): number;
    get isShowing(): boolean;
    get hostAttached(): boolean;
    get appIsResumed(): boolean;
    /** Remaining auto-dismiss time for the current message, if timed. */
    get remainingMs(): number | null;
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => NotificationManagerInAppSnapshot;
    private emitChange;
    isEligible(payload: NotifyPayload): boolean;
    /**
     * Queues a notification for custom in-app display. Returns false when the
     * message is not eligible (disabled, style none, invalid payload).
     */
    requestDisplay(payload: NotifyPayload): boolean;
    attachHost(): void;
    detachHost(): void;
    setAppResumed(resumed: boolean): void;
    tap(entryId?: number): void;
    selectAction(actionId: string, entryId?: number): void;
    dismiss(entryId?: number, reason?: NotificationManagerInAppDismissReason): void;
    clear(reason?: NotificationManagerInAppDismissReason): void;
    private guardedCurrent;
    private finish;
    private maybeAdvance;
    private startTimer;
    private pauseTimer;
    private resumeTimer;
    private cancelTimer;
    private emitDisplayError;
    dispose(): void;
}
