import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerNativeBridge } from './native';
import type { NotificationManagerAudioPlaybackState, NotificationManagerAudioRequest, NotificationManagerAudioStatus } from './types';
export declare function isActiveAudioStatus(status: NotificationManagerAudioStatus): boolean;
export declare function audioProgress(state: NotificationManagerAudioPlaybackState): number;
/**
 * Audio notification controller at `notificationManager.audio`.
 *
 * Plays a single remote audio notification with native media controls and
 * lock-screen metadata (Android media notification + MediaSession, iOS Now
 * Playing + remote command centre). All methods are failure-safe: validation
 * problems and native errors emit `audio_playback_error` and resolve to false
 * (or the last known state for `getPlaybackState`) instead of throwing.
 *
 * URLs must be HTTPS unless `allowInsecureUrls` is enabled in the SDK or audio
 * config. Titles, artist, album and artwork URL are forwarded to native media
 * controls as notification metadata; keep them free of sensitive personal data.
 */
export declare class NotificationManagerAudioController {
    private readonly options;
    private currentState;
    private readonly listeners;
    private disposed;
    private readonly allowInsecure;
    constructor(options: {
        bridge: NotificationManagerNativeBridge;
        events: NotificationManagerEventBus;
        config: {
            enabled: boolean;
            allowInsecureUrls: boolean;
            maxCacheBytes: number;
            maxFileBytes: number;
        };
        allowInsecureUrls: boolean;
    });
    get state(): NotificationManagerAudioPlaybackState;
    get enabled(): boolean;
    /** Subscribe to playback state changes. Returns an unsubscribe function. */
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => NotificationManagerAudioPlaybackState;
    /** Starts (or replaces) playback of an audio notification. */
    playAudioNotification(request: NotificationManagerAudioRequest): Promise<boolean>;
    play(request: NotificationManagerAudioRequest): Promise<boolean>;
    /** Pauses the active audio notification. */
    pause(): Promise<boolean>;
    /** Resumes a paused audio notification. */
    resume(): Promise<boolean>;
    /** Stops playback. Idempotent: resolves true when nothing is playing. */
    stop(): Promise<boolean>;
    /** Seeks to `positionMs` (clamped to zero and to the known duration). */
    seek(positionMs: number): Promise<boolean>;
    /** Refreshes and returns playback state; keeps the last state on failure. */
    getPlaybackState(): Promise<NotificationManagerAudioPlaybackState>;
    /** Applies a state reported by the native engine (method result or event). */
    handleNativeState(native: unknown): void;
    private control;
    private apply;
    private validate;
    private urlError;
    private errorCode;
    private fail;
    dispose(): void;
}
export declare function normalizeNativeAudioState(value: unknown): NotificationManagerAudioPlaybackState;
