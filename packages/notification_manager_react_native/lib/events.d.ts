import { type NotificationManagerEvent } from 'notification-manager-protocol';
export type NotificationManagerEventListener = (event: NotificationManagerEvent) => void;
/**
 * Central event bus. Mirrors Flutter's NotificationManagerEventBus: listeners are invoked
 * synchronously in subscription order inside try/catch, and recent events are
 * kept in a bounded ring buffer for diagnostics.
 */
export declare class NotificationManagerEventBus {
    private readonly options;
    private readonly listeners;
    private readonly history;
    private disposed;
    constructor(options?: {
        onEvent?: NotificationManagerEventListener;
        historySize?: number;
        now?: () => Date;
    });
    private get historySize();
    /** Most recent events, oldest first. */
    get recent(): NotificationManagerEvent[];
    get size(): number;
    on(listener: NotificationManagerEventListener): () => void;
    /** Alias of [on] for parity with common event-emitter APIs. */
    addListener(listener: NotificationManagerEventListener): () => void;
    emit(event: NotificationManagerEvent): void;
    emitNamed(name: string, options?: {
        notificationId?: string;
        attributes?: Record<string, unknown>;
        source?: string;
        timestamp?: Date;
    }): NotificationManagerEvent;
    dispose(): void;
}
