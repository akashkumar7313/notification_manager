import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

import type {
  NotificationManagerAudioPlaybackState,
  NotificationManagerChannelImportance,
  NotificationManagerNativeEvent,
  NotificationManagerNotificationChannel,
  NotificationManagerPermissionStatus,
  NotificationManagerShowResult,
} from './types';

export type { NotificationManagerNativeEvent } from './types';

export const NOTIFICATION_MANAGER_METHOD_CHANNEL = 'NotificationManagerNative';

/** Error thrown when the native engine reports a failure. */
export class NotificationManagerNativeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'NotificationManagerNativeError';
  }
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
  getPendingLocalNotifications(): Promise<
    Array<Record<string, unknown>>
  >;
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

const VALID_PERMISSION_STATUSES: NotificationManagerPermissionStatus[] = [
  'granted',
  'denied',
  'not_determined',
  'provisional',
];

function normalizePermissionStatus(value: unknown): NotificationManagerPermissionStatus {
  return VALID_PERMISSION_STATUSES.includes(value as NotificationManagerPermissionStatus)
    ? (value as NotificationManagerPermissionStatus)
    : 'denied';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeAudioState(value: unknown): NotificationManagerAudioPlaybackState {
  const map = asRecord(value) ?? {};
  const status = typeof map.status === 'string' ? map.status : 'idle';
  const allowed = [
    'idle',
    'loading',
    'playing',
    'paused',
    'stopped',
    'completed',
    'error',
  ];
  const position = typeof map.position_ms === 'number' ? map.position_ms : 0;
  const duration = typeof map.duration_ms === 'number' ? map.duration_ms : 0;
  const state: NotificationManagerAudioPlaybackState = {
    status: (allowed.includes(status) ? status : 'idle') as NotificationManagerAudioPlaybackState['status'],
    positionMs: Math.max(0, position),
    durationMs: Math.max(0, duration),
  };
  if (typeof map.audio_id === 'string') state.audioId = map.audio_id;
  if (typeof map.url === 'string') state.url = map.url;
  if (typeof map.title === 'string') state.title = map.title;
  if (typeof map.artist === 'string') state.artist = map.artist;
  if (typeof map.artwork_url === 'string') state.artworkUrl = map.artwork_url;
  if (typeof map.error_code === 'string') state.errorCode = map.error_code;
  if (typeof map.error_message === 'string') state.errorMessage = map.error_message;
  return state;
}

function parseNativeError(error: unknown): never {
  const record = asRecord(error) ?? {};
  const code = typeof record.code === 'string' ? record.code : 'native_error';
  const message =
    typeof record.message === 'string' ? record.message : String(error);
  throw new NotificationManagerNativeError(code, message);
}

/**
 * Default bridge backed by NativeModules.NotificationManagerNative. When the native module
 * is missing (Expo Go, unit tests without mocks, web) every call rejects with
 * NotificationManagerNativeError('native_module_unavailable'); the SDK catches native
 * errors and emits `notification_delivery_error` instead of crashing.
 */
export class ReactNativeNativeBridge implements NotificationManagerNativeBridge {
  private readonly module: NativeModuleShape | null;
  private readonly emitter: NativeEventEmitter | null;

  constructor(nativeModule?: NativeModuleShape | null) {
    if (nativeModule !== undefined) {
      this.module = nativeModule;
    } else {
      this.module =
        (NativeModules.NotificationManagerNative as NativeModuleShape | undefined) ?? null;
    }
    this.emitter = this.module
      ? new NativeEventEmitter(this.module as never)
      : null;
  }

  private requireModule(): NativeModuleShape {
    if (!this.module) {
      throw new NotificationManagerNativeError(
        'native_module_unavailable',
        `NotificationManagerNative native module is not linked on ${Platform.OS}`,
      );
    }
    return this.module;
  }

  private async call<T>(fn: (module: NativeModuleShape) => Promise<T>): Promise<T> {
    try {
      return await fn(this.requireModule());
    } catch (error) {
      if (error instanceof NotificationManagerNativeError) throw error;
      return parseNativeError(error);
    }
  }

  initialize(config: Record<string, unknown>): Promise<void> {
    return this.call((m) => m.initialize(config));
  }

  requestPermission(): Promise<NotificationManagerPermissionStatus> {
    return this.call(async (m) =>
      normalizePermissionStatus(await m.requestPermission()),
    );
  }

  getPermissionStatus(): Promise<NotificationManagerPermissionStatus> {
    return this.call(async (m) =>
      normalizePermissionStatus(await m.getPermissionStatus()),
    );
  }

  openNotificationSettings(): Promise<void> {
    return this.call((m) => m.openNotificationSettings());
  }

  showLocalNotification(
    request: Record<string, unknown>,
  ): Promise<NotificationManagerShowResult> {
    return this.call(async (m) => {
      const raw = (await m.showLocalNotification(request)) ?? {};
      const result: NotificationManagerShowResult = {
        displayed: raw.displayed === true,
        deduped: raw.deduped === true,
      };
      if (typeof raw.notification_id === 'string') {
        result.notificationId = raw.notification_id;
      }
      if (typeof raw.error === 'string') result.error = raw.error;
      return result;
    });
  }

  scheduleLocalNotification(request: Record<string, unknown>): Promise<void> {
    return this.call((m) => m.scheduleLocalNotification(request));
  }

  cancelLocalNotification(id: string): Promise<void> {
    return this.call((m) => m.cancelLocalNotification(id));
  }

  cancelAllLocalNotifications(): Promise<void> {
    return this.call((m) => m.cancelAllLocalNotifications());
  }

  getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>> {
    return this.call(async (m) => {
      const raw = await m.getPendingLocalNotifications();
      return Array.isArray(raw) ? raw : [];
    });
  }

  createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<void> {
    return this.call((m) =>
      m.createNotificationChannel({
        ...channel,
        importance: channel.importance ?? ('default' as NotificationManagerChannelImportance),
      }),
    );
  }

  deleteNotificationChannel(id: string): Promise<void> {
    return this.call((m) => m.deleteNotificationChannel(id));
  }

  getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]> {
    return this.call(async (m) => {
      const raw = await m.getNotificationChannels();
      return Array.isArray(raw)
        ? (raw.filter(asRecord) as unknown as NotificationManagerNotificationChannel[])
        : [];
    });
  }

  setBadgeCount(count: number): Promise<void> {
    return this.call((m) => m.setBadgeCount(Math.max(0, Math.trunc(count))));
  }

  getBadgeCount(): Promise<number> {
    return this.call(async (m) => {
      const count = await m.getBadgeCount();
      return typeof count === 'number' ? Math.max(0, count) : 0;
    });
  }

  getInitialNotification(): Promise<Record<string, unknown> | null> {
    return this.call(async (m) => asRecord(await m.getInitialNotification()));
  }

  audioPlay(request: Record<string, unknown>): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) => normalizeAudioState(await m.audioPlay(request)));
  }

  audioPause(): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) => normalizeAudioState(await m.audioPause()));
  }

  audioResume(): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) => normalizeAudioState(await m.audioResume()));
  }

  audioStop(): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) => normalizeAudioState(await m.audioStop()));
  }

  audioSeek(positionMs: number): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) =>
      normalizeAudioState(await m.audioSeek(Math.max(0, Math.trunc(positionMs)))),
    );
  }

  audioGetState(): Promise<NotificationManagerAudioPlaybackState> {
    return this.call(async (m) => normalizeAudioState(await m.audioGetState()));
  }

  addListener(listener: (event: NotificationManagerNativeEvent) => void): () => void {
    if (!this.emitter) return () => {};
    const subscription = this.emitter.addListener(
      'NotificationManagerEvent',
      (raw: unknown) => {
        const event = asRecord(raw);
        if (!event || typeof event.type !== 'string') return;
        listener(event as NotificationManagerNativeEvent);
      },
    );
    return () => subscription.remove();
  }
}

/** In-memory bridge for tests and demo fallback on unsupported platforms. */
export class InMemoryNativeBridge implements NotificationManagerNativeBridge {
  config: Record<string, unknown> = {};
  calls: Array<{ method: string; args: unknown[] }> = [];
  eventListeners = new Set<(event: NotificationManagerNativeEvent) => void>();
  initialNotification: Record<string, unknown> | null = null;
  permission: NotificationManagerPermissionStatus = 'granted';
  displayed: Map<string, NotificationManagerPendingNotificationRecord> = new Map();
  channels = new Map<string, NotificationManagerNotificationChannel>();
  badge = 0;
  audioState: NotificationManagerAudioPlaybackState = { status: 'idle', positionMs: 0, durationMs: 0 };
  private recorded = new Set<string>();

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args });
  }

  async initialize(config: Record<string, unknown>): Promise<void> {
    this.record('initialize', [config]);
    this.config = config;
  }

  async requestPermission(): Promise<NotificationManagerPermissionStatus> {
    this.record('requestPermission', []);
    return this.permission;
  }

  async getPermissionStatus(): Promise<NotificationManagerPermissionStatus> {
    this.record('getPermissionStatus', []);
    return this.permission;
  }

  async openNotificationSettings(): Promise<void> {
    this.record('openNotificationSettings', []);
  }

  private async display(
    payload: Record<string, unknown>,
  ): Promise<NotificationManagerShowResult> {
    if (this.permission !== 'granted' && this.permission !== 'provisional') {
      return { displayed: false, deduped: false, error: 'permission_denied' };
    }
    const id = typeof payload.id === 'string' ? payload.id : '';
    const windowMs =
      typeof this.config.dedupWindowMs === 'number'
        ? this.config.dedupWindowMs
        : 300000;
    if (windowMs > 0 && id && this.recorded.has(id)) {
      return { displayed: false, deduped: true };
    }
    if (id) this.recorded.add(id);
    this.displayed.set(id, {
      payload,
      at: Date.now(),
    });
    return { displayed: true, deduped: false, notificationId: id };
  }

  async showLocalNotification(
    request: Record<string, unknown>,
  ): Promise<NotificationManagerShowResult> {
    this.record('showLocalNotification', [request]);
    return this.display((asRecord(request.payload) ?? {}) as Record<string, unknown>);
  }

  async scheduleLocalNotification(request: Record<string, unknown>): Promise<void> {
    this.record('scheduleLocalNotification', [request]);
    const payload = (asRecord(request.payload) ?? {}) as Record<string, unknown>;
    const id = typeof payload.id === 'string' ? payload.id : '';
    if (id) {
      this.displayed.set(id, {
        payload,
        at: typeof request.scheduled_at_ms === 'number' ? request.scheduled_at_ms : 0,
        scheduled: true,
      });
    }
  }

  async cancelLocalNotification(id: string): Promise<void> {
    this.record('cancelLocalNotification', [id]);
    this.displayed.delete(id);
  }

  async cancelAllLocalNotifications(): Promise<void> {
    this.record('cancelAllLocalNotifications', []);
    this.displayed.clear();
  }

  async getPendingLocalNotifications(): Promise<Array<Record<string, unknown>>> {
    this.record('getPendingLocalNotifications', []);
    return [...this.displayed.values()]
      .filter((entry) => entry.scheduled)
      .map((entry) => ({
        payload: entry.payload,
        scheduled_at_ms: entry.at,
      }));
  }

  async createNotificationChannel(channel: NotificationManagerNotificationChannel): Promise<void> {
    this.record('createNotificationChannel', [channel]);
    this.channels.set(channel.id, channel);
  }

  async deleteNotificationChannel(id: string): Promise<void> {
    this.record('deleteNotificationChannel', [id]);
    this.channels.delete(id);
  }

  async getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]> {
    this.record('getNotificationChannels', []);
    return [...this.channels.values()];
  }

  async setBadgeCount(count: number): Promise<void> {
    this.record('setBadgeCount', [count]);
    this.badge = count;
  }

  async getBadgeCount(): Promise<number> {
    this.record('getBadgeCount', []);
    return this.badge;
  }

  async getInitialNotification(): Promise<Record<string, unknown> | null> {
    this.record('getInitialNotification', []);
    const value = this.initialNotification;
    this.initialNotification = null;
    return value;
  }

  async audioPlay(request: Record<string, unknown>): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioPlay', [request]);
    this.audioState = {
      status: 'loading',
      audioId: request.id as string | undefined,
      url: request.url as string | undefined,
      title: request.title as string | undefined,
      artist: request.artist as string | undefined,
      artworkUrl: request.artwork_url as string | undefined,
      positionMs: 0,
      durationMs: 0,
    };
    return this.audioState;
  }

  async audioPause(): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioPause', []);
    if (this.audioState.status === 'playing' || this.audioState.status === 'loading') {
      this.audioState = { ...this.audioState, status: 'paused' };
    }
    return this.audioState;
  }

  async audioResume(): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioResume', []);
    if (this.audioState.status === 'paused') {
      this.audioState = { ...this.audioState, status: 'playing' };
    }
    return this.audioState;
  }

  async audioStop(): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioStop', []);
    this.audioState = { ...this.audioState, status: 'stopped', positionMs: 0 };
    return this.audioState;
  }

  async audioSeek(positionMs: number): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioSeek', [positionMs]);
    this.audioState = { ...this.audioState, positionMs };
    return this.audioState;
  }

  async audioGetState(): Promise<NotificationManagerAudioPlaybackState> {
    this.record('audioGetState', []);
    return this.audioState;
  }

  addListener(listener: (event: NotificationManagerNativeEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  emitEvent(event: NotificationManagerNativeEvent): void {
    for (const listener of [...this.eventListeners]) listener(event);
  }
}

export interface NotificationManagerPendingNotificationRecord {
  payload: Record<string, unknown>;
  at: number;
  scheduled?: boolean;
}
