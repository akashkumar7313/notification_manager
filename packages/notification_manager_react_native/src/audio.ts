import {
  isAllowedImageUrl,
  NotificationManagerEventNames,
  NotificationManagerPayloadLimits,
} from 'notification-manager-protocol';

import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerNativeBridge } from './native';
import type {
  NotificationManagerAudioPlaybackState,
  NotificationManagerAudioRequest,
  NotificationManagerAudioStatus,
} from './types';

const AUDIO_ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const MAX_ARTIST_LENGTH = 200;
const MAX_ALBUM_LENGTH = 200;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function isActiveAudioStatus(status: NotificationManagerAudioStatus): boolean {
  return status === 'loading' || status === 'playing' || status === 'paused';
}

export function audioProgress(state: NotificationManagerAudioPlaybackState): number {
  if (state.durationMs <= 0) return 0;
  return Math.min(1, Math.max(0, state.positionMs / state.durationMs));
}

function isValidText(value: string, maxLength: number): boolean {
  return value.length <= maxLength && !CONTROL_CHARACTERS.test(value);
}

function schemeOf(value: string): string | null {
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(value);
  return match ? match[1].toLowerCase() : null;
}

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
export class NotificationManagerAudioController {
  private currentState: NotificationManagerAudioPlaybackState = {
    status: 'idle',
    positionMs: 0,
    durationMs: 0,
  };
  private readonly listeners = new Set<() => void>();
  private disposed = false;
  private readonly allowInsecure: boolean;

  constructor(
    private readonly options: {
      bridge: NotificationManagerNativeBridge;
      events: NotificationManagerEventBus;
      config: {
        enabled: boolean;
        allowInsecureUrls: boolean;
        maxCacheBytes: number;
        maxFileBytes: number;
      };
      allowInsecureUrls: boolean;
    },
  ) {
    this.allowInsecure =
      options.allowInsecureUrls || options.config.allowInsecureUrls;
  }

  get state(): NotificationManagerAudioPlaybackState {
    return this.currentState;
  }

  get enabled(): boolean {
    return this.options.config.enabled;
  }

  /** Subscribe to playback state changes. Returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): NotificationManagerAudioPlaybackState => this.currentState;

  /** Starts (or replaces) playback of an audio notification. */
  async playAudioNotification(
    request: NotificationManagerAudioRequest,
  ): Promise<boolean> {
    if (!this.options.config.enabled) {
      this.fail('play', 'audio_disabled');
      return false;
    }
    const error = this.validate(request);
    if (error !== null) {
      this.fail('play', error);
      return false;
    }
    try {
      const nativeState = await this.options.bridge.audioPlay({
        id: request.id,
        url: request.url,
        title: request.title ?? null,
        artist: request.artist ?? null,
        album: request.album ?? null,
        artwork_url: request.artworkUrl ?? null,
        loop: request.loop === true,
        max_cache_bytes: this.options.config.maxCacheBytes,
        max_file_bytes: this.options.config.maxFileBytes,
        allow_insecure_urls: this.allowInsecure,
      });
      return this.apply(nativeState);
    } catch (error) {
      this.fail('play', this.errorCode(error));
      return false;
    }
  }

  play(request: NotificationManagerAudioRequest): Promise<boolean> {
    return this.playAudioNotification(request);
  }

  /** Pauses the active audio notification. */
  async pause(): Promise<boolean> {
    return this.control('pause', () => this.options.bridge.audioPause(), (s) =>
      s.status === 'paused',
    );
  }

  /** Resumes a paused audio notification. */
  async resume(): Promise<boolean> {
    return this.control('resume', () => this.options.bridge.audioResume(), (s) =>
      s.status === 'playing',
    );
  }

  /** Stops playback. Idempotent: resolves true when nothing is playing. */
  async stop(): Promise<boolean> {
    if (this.disposed) return false;
    if (!isActiveAudioStatus(this.currentState.status)) return true;
    try {
      const nativeState = await this.options.bridge.audioStop();
      return this.apply(nativeState);
    } catch (error) {
      this.fail('stop', this.errorCode(error));
      return false;
    }
  }

  /** Seeks to `positionMs` (clamped to zero and to the known duration). */
  async seek(positionMs: number): Promise<boolean> {
    if (this.disposed) return false;
    if (!isActiveAudioStatus(this.currentState.status)) {
      this.fail('seek', 'no_active_audio');
      return false;
    }
    let target = Math.trunc(positionMs);
    if (!Number.isFinite(target) || target < 0) target = 0;
    const duration = this.currentState.durationMs;
    if (duration > 0 && target > duration) target = duration;
    try {
      const nativeState = await this.options.bridge.audioSeek(target);
      return this.apply(nativeState);
    } catch (error) {
      this.fail('seek', this.errorCode(error));
      return false;
    }
  }

  /** Refreshes and returns playback state; keeps the last state on failure. */
  async getPlaybackState(): Promise<NotificationManagerAudioPlaybackState> {
    if (this.disposed) return this.currentState;
    try {
      const nativeState = await this.options.bridge.audioGetState();
      this.apply(nativeState);
    } catch {
      // Keep the last known state; the native player may be unavailable.
    }
    return this.currentState;
  }

  /** Applies a state reported by the native engine (method result or event). */
  handleNativeState(native: unknown): void {
    this.apply(normalizeNativeAudioState(native));
  }

  private async control(
    stage: string,
    call: () => Promise<NotificationManagerAudioPlaybackState>,
    alreadyInState: (state: NotificationManagerAudioPlaybackState) => boolean,
  ): Promise<boolean> {
    if (this.disposed) return false;
    const current = this.currentState;
    if (!isActiveAudioStatus(current.status)) {
      this.fail(stage, 'no_active_audio');
      return false;
    }
    if (alreadyInState(current)) return true;
    try {
      const nativeState = await call();
      return this.apply(nativeState);
    } catch (error) {
      this.fail(stage, this.errorCode(error));
      return false;
    }
  }

  private apply(nativeState: NotificationManagerAudioPlaybackState): boolean {
    if (this.disposed) return false;
    const next = nativeState;
    const previous = this.currentState;
    this.currentState = next;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // Ignore consumer listener errors.
      }
    }
    if (next.status === 'error') {
      this.fail('playback', next.errorCode ?? 'playback_error');
      return false;
    }
    if (
      previous.status !== next.status ||
      previous.audioId !== next.audioId
    ) {
      const attributes: Record<string, unknown> = { status: next.status };
      if (next.audioId) attributes.audio_id = next.audioId;
      if (next.durationMs > 0) attributes.duration_ms = next.durationMs;
      this.options.events.emitNamed(
        NotificationManagerEventNames.audioPlaybackStateChanged,
        { attributes },
      );
    }
    return true;
  }

  private validate(request: NotificationManagerAudioRequest): string | null {
    if (!AUDIO_ID.test(request.id)) return 'invalid_audio_id';
    const urlError = this.urlError(
      request.url,
      'invalid_audio_url',
      'unsafe_audio_url',
    );
    if (urlError) return urlError;
    if (
      request.title !== undefined &&
      !isValidText(request.title, NotificationManagerPayloadLimits.maxTitleLength)
    ) {
      return 'invalid_title';
    }
    if (
      request.artist !== undefined &&
      !isValidText(request.artist, MAX_ARTIST_LENGTH)
    ) {
      return 'invalid_artist';
    }
    if (
      request.album !== undefined &&
      !isValidText(request.album, MAX_ALBUM_LENGTH)
    ) {
      return 'invalid_album';
    }
    if (request.artworkUrl !== undefined && request.artworkUrl.length > 0) {
      const artworkError = this.urlError(
        request.artworkUrl,
        'invalid_artwork_url',
        'unsafe_artwork_url',
      );
      if (artworkError) return artworkError;
    }
    return null;
  }

  private urlError(
    value: string,
    invalidCode: string,
    unsafeCode: string,
  ): string | null {
    if (
      !value ||
      value.length > NotificationManagerPayloadLimits.maxUrlLength ||
      /[\u0000-\u001f\u007f\s]/.test(value)
    ) {
      return invalidCode;
    }
    const scheme = schemeOf(value);
    if (!scheme) return invalidCode;
    if (scheme !== 'https' && scheme !== 'http') return unsafeCode;
    if (scheme === 'http' && !this.allowInsecure) return unsafeCode;
    if (!isAllowedImageUrl(value, { allowInsecureUrls: this.allowInsecure })) {
      return invalidCode;
    }
    return null;
  }

  private errorCode(error: unknown): string {
    if (error && typeof error === 'object' && 'code' in error) {
      const code = (error as { code?: unknown }).code;
      if (typeof code === 'string' && code.length > 0) return code;
    }
    return error instanceof Error ? error.name : typeof error;
  }

  private fail(stage: string, code: string): void {
    if (this.disposed) return;
    this.options.events.emitNamed(NotificationManagerEventNames.audioPlaybackError, {
      attributes: { stage, error_code: code },
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
  }
}

export function normalizeNativeAudioState(
  value: unknown,
): NotificationManagerAudioPlaybackState {
  const map =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const status = typeof map.status === 'string' ? map.status : 'idle';
  const allowed: NotificationManagerAudioStatus[] = [
    'idle',
    'loading',
    'playing',
    'paused',
    'stopped',
    'completed',
    'error',
  ];
  const state: NotificationManagerAudioPlaybackState = {
    status: (allowed.includes(status as NotificationManagerAudioStatus)
      ? status
      : 'idle') as NotificationManagerAudioStatus,
    positionMs:
      typeof map.position_ms === 'number' ? Math.max(0, map.position_ms) : 0,
    durationMs:
      typeof map.duration_ms === 'number' ? Math.max(0, map.duration_ms) : 0,
  };
  // Accept both the wire shape (snake_case) and the normalised shape.
  const audioId = map.audio_id ?? map.audioId;
  const url = map.url;
  const title = map.title;
  const artist = map.artist;
  const artworkUrl = map.artwork_url ?? map.artworkUrl;
  const errorCode = map.error_code ?? map.errorCode;
  const errorMessage = map.error_message ?? map.errorMessage;
  if (typeof audioId === 'string') state.audioId = audioId;
  if (typeof url === 'string') state.url = url;
  if (typeof title === 'string') state.title = title;
  if (typeof artist === 'string') state.artist = artist;
  if (typeof artworkUrl === 'string') state.artworkUrl = artworkUrl;
  if (typeof errorCode === 'string') state.errorCode = errorCode;
  if (typeof errorMessage === 'string') state.errorMessage = errorMessage;
  return state;
}
