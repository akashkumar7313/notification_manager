import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerFIAMBackend } from './push';
/**
 * Firebase In-App Messaging facade. Separate from the NotificationManager custom in-app
 * UI: FIAM campaigns are composed in the Firebase console and rendered by the
 * Firebase SDK, and this class only forwards FIAM controls and (when the
 * backend provides them) lifecycle events onto the NotificationManager event bus.
 */
export declare class NotificationManagerFIAM {
    private readonly options;
    private backend;
    private unsubscribe;
    constructor(options: {
        events: NotificationManagerEventBus;
        backend?: NotificationManagerFIAMBackend;
    });
    get isAvailable(): boolean;
    attach(backend: NotificationManagerFIAMBackend): void;
    detach(): void;
    /**
     * Sends a contextual trigger to Firebase In-App Messaging. The name must be
     * 1-100 characters of `[A-Za-z0-9_.-]`. Returns false when Firebase is not
     * available or rejects the trigger; emits `fiam_trigger_sent` on success.
     */
    triggerEvent(eventName: string): Promise<boolean>;
    setMessagesSuppressed(suppressed: boolean): Promise<boolean>;
    setAutomaticDataCollectionEnabled(enabled: boolean): Promise<boolean>;
    private forward;
    private emitError;
    private errorCode;
}
