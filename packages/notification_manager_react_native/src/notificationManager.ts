import {
  effectiveStyle,
  isPayloadExpired,
  NotificationManagerErrorCodes,
  NotificationManagerEventNames,
  NotificationManagerInboxSource,
  parsePayload,
  payloadFromFcm,
  type FcmRemoteMessage,
  type NotifyAction,
  type NotifyNavigation,
  type NotifyParseResult,
  type NotifyPayload,
  type NotifyProtocolOptions,
} from 'notification-manager-protocol';

import { NotificationManagerAudioController } from './audio';
import { resolveConfig, toNativeConfig } from './config';
import { NotificationManagerDeduplicator } from './dedup';
import { NotificationManagerEventBus, type NotificationManagerEventListener } from './events';
import { NotificationManagerFIAM } from './fiam';
import { NotificationManagerInAppController } from './inAppController';
import {
  createDefaultInboxStore,
  NotificationManagerInboxManager,
  type NotificationManagerInboxStore,
} from './inbox';
import {
  ReactNativeNativeBridge,
  type NotificationManagerNativeBridge,
  type NotificationManagerNativeEvent,
} from './native';
import {
  NotificationManagerNavigationManager,
  type NotificationManagerNavigationAdapter,
} from './navigation';
import {
  FirebaseFIAMBackend,
  FirebaseMessagingTransport,
  type NotificationManagerPushTransport,
} from './push';
import type {
  NotificationManagerChannelImportance,
  NotificationManagerConfig,
  NotificationManagerInAppConfig,
  NotificationManagerNotificationChannel,
  NotificationManagerPermissionStatus,
  NotificationManagerPendingLocalNotification,
  NotificationManagerShowResult,
} from './types';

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

function toDate(value: Date | number | string): Date {
  if (value instanceof Date) return value;
  return new Date(value);
}

function msToIso(value: number | Date): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  if (error instanceof Error) return error.name;
  return typeof error;
}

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
export class NotificationManager {
  private static sharedInstance: NotificationManager | null = null;

  /** Shared SDK instance used by applications. */
  static get shared(): NotificationManager {
    if (!NotificationManager.sharedInstance) NotificationManager.sharedInstance = new NotificationManager();
    return NotificationManager.sharedInstance;
  }

  private readonly bridge: NotificationManagerNativeBridge;
  private readonly customTransport: NotificationManagerPushTransport | null | undefined;
  private readonly customInboxStore?: NotificationManagerInboxStore;
  private readonly clock: () => Date;
  private readonly tokenTimeoutMs: number;

  private readonly bus: NotificationManagerEventBus;
  private readonly fiamController: NotificationManagerFIAM;

  private configValue: ReturnType<typeof resolveConfig> | null = null;
  private rawConfig: NotificationManagerConfig | null = null;
  private options: NotifyProtocolOptions = {};
  private dedup: NotificationManagerDeduplicator | null = null;
  private inboxManager: NotificationManagerInboxManager | null = null;
  private navigationManager: NotificationManagerNavigationManager | null = null;
  private inAppController: NotificationManagerInAppController | null = null;
  private audioController: NotificationManagerAudioController | null = null;

  private readonly pendingAdapters: NotificationManagerNavigationAdapter[] = [];
  private readonly cleanups: Array<() => void> = [];
  private readonly recentTaps = new Map<string, number>();
  private transportInstance: NotificationManagerPushTransport | null = null;
  private fiamBackend: FirebaseFIAMBackend | null = null;

  private configured = false;
  private disposed = false;
  private transportReady = false;
  private tokenValue: string | null = null;
  private permissionValue: NotificationManagerPermissionStatus = 'not_determined';

  private static readonly TAP_DISMISS_WINDOW_MS = 5000;

  constructor(options: NotificationManagerOptions = {}) {
    this.bridge = options.bridge ?? new ReactNativeNativeBridge();
    this.customTransport = options.transport;
    this.customInboxStore = options.inboxStore;
    this.clock = options.clock ?? (() => new Date());
    this.tokenTimeoutMs = Math.max(100, options.tokenTimeoutMs ?? 10000);
    this.bus = new NotificationManagerEventBus({
      historySize: 100,
      onEvent: (event) => {
        try {
          this.configValue?.onEvent?.(event);
        } catch {
          // Consumer callbacks must never break SDK internals.
        }
      },
    });
    this.fiamController = new NotificationManagerFIAM({ events: this.bus });
  }

  // -------------------------------------------------------------------------
  // State accessors
  // -------------------------------------------------------------------------

  get isConfigured(): boolean {
    return this.configured;
  }

  get config(): NotificationManagerConfig {
    if (!this.rawConfig) {
      throw new Error(
        'NotificationManager is not configured. Call await notificationManager.configure(...) first.',
      );
    }
    return this.rawConfig;
  }

  get events(): NotificationManagerEventBus {
    return this.bus;
  }

  /** Subscribe to every SDK event. Returns an unsubscribe function. */
  on(listener: NotificationManagerEventListener): () => void {
    return this.bus.on(listener);
  }

  get inbox(): NotificationManagerInboxManager {
    return this.require(this.inboxManager, 'inbox');
  }

  get navigation(): NotificationManagerNavigationManager {
    return this.require(this.navigationManager, 'navigation');
  }

  get inApp(): NotificationManagerInAppController {
    return this.require(this.inAppController, 'inApp');
  }

  get audio(): NotificationManagerAudioController {
    return this.require(this.audioController, 'audio');
  }

  get fiam(): NotificationManagerFIAM {
    return this.fiamController;
  }

  /** Current FCM registration token, when a push transport is available. */
  get deviceToken(): string | null {
    return this.tokenValue;
  }

  get permissionStatus(): NotificationManagerPermissionStatus {
    return this.permissionValue;
  }

  /** Whether the push transport initialised successfully. */
  get pushAvailable(): boolean {
    return this.transportReady;
  }

  // -------------------------------------------------------------------------
  // Configuration
  // -------------------------------------------------------------------------

  /**
   * Initialises the SDK: native engines, inbox persistence, cold-start
   * notification, push transport and Firebase In-App Messaging. Never throws
   * for native/Firebase failures; those are reported as
   * `notification_delivery_error` events and local features stay available.
   */
  async configure(config: NotificationManagerConfig = {}): Promise<void> {
    if (this.disposed) throw new Error('This NotificationManager instance was disposed.');
    if (this.rawConfig) {
      throw new Error(
        'NotificationManager is already configured. configure() may only be called once per instance.',
      );
    }
    const resolved = resolveConfig(config);
    this.rawConfig = config;
    this.configValue = resolved;
    this.options = {
      allowInsecureUrls: resolved.allowInsecureUrls,
      allowedLinkSchemes: [...resolved.allowedLinkSchemes],
    };
    this.dedup = new NotificationManagerDeduplicator(resolved.dedupWindowMs, () =>
      this.clock().getTime(),
    );

    const inboxStore =
      this.customInboxStore ??
      (await createDefaultInboxStore(resolved.inbox.storageKey));
    const inbox = new NotificationManagerInboxManager({
      store: inboxStore,
      events: this.bus,
      sync: resolved.inbox.sync,
      maxItems: resolved.inbox.maxItems,
      storageKey: resolved.inbox.storageKey,
      enabled: resolved.inbox.enabled,
      clock: this.clock,
    });
    this.inboxManager = inbox;

    const navigation = new NotificationManagerNavigationManager({
      config: resolved.navigation,
      events: this.bus,
      clock: () => this.clock().getTime(),
    });
    this.navigationManager = navigation;
    for (const adapter of this.pendingAdapters) navigation.addAdapter(adapter);
    this.pendingAdapters.length = 0;

    const inApp = new NotificationManagerInAppController({
      config: config.inApp,
      events: this.bus,
      clock: () => this.clock().getTime(),
    });
    inApp.onTap = (payload) => {
      void this.processClick(payload, { via: 'in_app', coldStart: false });
    };
    inApp.onAction = (payload, action) => {
      void this.processClick(payload, {
        actionId: action.id,
        via: 'in_app',
        coldStart: false,
      });
    };
    this.inAppController = inApp;

    this.audioController = new NotificationManagerAudioController({
      bridge: this.bridge,
      events: this.bus,
      config: resolved.audio,
      allowInsecureUrls: resolved.allowInsecureUrls,
    });

    let nativeReady = false;
    try {
      await this.bridge.initialize(toNativeConfig(resolved));
      nativeReady = true;
    } catch (error) {
      this.emitDeliveryError('native_init', errorCode(error));
    }
    try {
      const unsubscribe = this.bridge.addListener((event) => {
        void this.handleNativeEvent(event);
      });
      this.cleanups.push(unsubscribe);
    } catch (error) {
      this.emitDeliveryError('native_events', errorCode(error));
    }

    await inbox.load();

    let initialLocal: Record<string, unknown> | null = null;
    if (nativeReady) {
      try {
        initialLocal = await this.bridge.getInitialNotification();
      } catch (error) {
        this.emitDeliveryError('initial_notification', errorCode(error));
      }
    }

    let initialRemote: FcmRemoteMessage | null = null;
    if (resolved.firebaseEnabled) {
      const transport =
        this.customTransport === undefined
          ? new FirebaseMessagingTransport()
          : this.customTransport;
      if (transport) {
        this.transportInstance = transport;
        try {
          await transport.initialize();
          this.transportReady = true;
        } catch (error) {
          const stage =
            error && typeof error === 'object' && 'stage' in error
              ? String((error as { stage?: unknown }).stage)
              : 'firebase_init';
          this.emitDeliveryError(stage, errorCode(error));
        }
        if (this.transportReady) {
          this.subscribeTransport(transport);
          try {
            const token = await this.withTimeout(transport.getToken());
            if (token && token.length > 0) {
              this.tokenValue = token;
              this.bus.emitNamed(NotificationManagerEventNames.tokenGenerated, {
                attributes: { token_length: token.length },
              });
            }
          } catch (error) {
            const code =
              error instanceof Error && error.message === 'timeout'
                ? 'timeout'
                : errorCode(error);
            this.emitDeliveryError('token', code);
          }
          try {
            initialRemote = await transport.getInitialMessage();
          } catch (error) {
            this.emitDeliveryError('initial_message', errorCode(error));
          }
          if (resolved.fiam.enabled) {
            try {
              const backend = new FirebaseFIAMBackend();
              await backend.initialize();
              this.fiamBackend = backend;
              this.fiamController.attach(backend);
            } catch (error) {
              this.emitDeliveryError('fiam', errorCode(error));
            }
          }
        }
      }
    }

    this.configured = true;
    this.bus.emitNamed(NotificationManagerEventNames.sdkInitialized, {
      attributes: {
        platform: 'react_native',
        native: nativeReady,
        push: this.transportReady,
        inbox: resolved.inbox.enabled,
        fiam: this.fiamController.isAvailable,
      },
    });

    // Cold-start taps: a local notification tap is handled first, then a
    // remote notification that launched the app. Click dedup makes handling
    // both harmless when they refer to the same notification.
    if (initialLocal) {
      await this.handleNativeEvent(initialLocal as NotificationManagerNativeEvent);
    }
    if (initialRemote) {
      await this.handleRemoteOpen(initialRemote, true);
    }

    if (resolved.autoRequestPermission) {
      setTimeout(() => {
        if (!this.disposed) void this.requestPermission();
      }, 0);
    }
  }

  private withTimeout<T>(promise: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('timeout'));
      }, this.tokenTimeoutMs);
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  // -------------------------------------------------------------------------
  // Permissions
  // -------------------------------------------------------------------------

  async requestPermission(): Promise<NotificationManagerPermissionStatus> {
    this.assertConfigured();
    let status: NotificationManagerPermissionStatus;
    const transport = this.transportInstance;
    if (this.transportReady && transport) {
      try {
        status = await transport.requestPermission();
      } catch (error) {
        this.emitDeliveryError('permission', errorCode(error));
        status = await this.platformPermission();
      }
    } else {
      status = await this.platformPermission();
    }
    this.permissionValue = status;
    if (status === 'granted' || status === 'provisional') {
      this.bus.emitNamed(NotificationManagerEventNames.permissionGranted, {
        attributes: { status },
      });
    } else if (status === 'denied') {
      this.bus.emitNamed(NotificationManagerEventNames.permissionDenied, {
        attributes: { status },
      });
    }
    return status;
  }

  private async platformPermission(): Promise<NotificationManagerPermissionStatus> {
    try {
      return await this.bridge.requestPermission();
    } catch (error) {
      this.emitDeliveryError('permission', errorCode(error));
      return 'not_determined';
    }
  }

  /** Reads the current permission status from the OS. */
  async getPermissionStatus(): Promise<NotificationManagerPermissionStatus> {
    this.assertConfigured();
    try {
      const status = await this.bridge.getPermissionStatus();
      this.permissionValue = status;
      return status;
    } catch (error) {
      this.emitDeliveryError('permission_status', errorCode(error));
      return this.permissionValue;
    }
  }

  /** Opens the OS notification settings for this app. */
  async openNotificationSettings(): Promise<boolean> {
    this.assertConfigured();
    try {
      await this.bridge.openNotificationSettings();
      return true;
    } catch (error) {
      this.emitDeliveryError('open_settings', errorCode(error));
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Local notifications
  // -------------------------------------------------------------------------

  /**
   * Shows a local notification immediately through the native engine. The
   * engine deduplicates unscheduled notifications with the same payload id
   * within the dedup window. Never throws.
   */
  async showLocalNotification(
    payload: NotifyPayload,
    _options: NotificationManagerShowOptions = {},
  ): Promise<NotificationManagerShowResult> {
    this.assertConfigured();
    const invalid = this.validatePayload(payload);
    if (invalid !== null) {
      this.emitDeliveryError('validate', invalid, payload.id);
      return { displayed: false, deduped: false, error: invalid };
    }
    try {
      const result = await this.bridge.showLocalNotification({
        payload: payload as unknown as Record<string, unknown>,
      });
      if (result.displayed) {
        await this.inbox.addPayload(payload, {
          source: NotificationManagerInboxSource.local,
        });
        this.bus.emitNamed(NotificationManagerEventNames.notificationDisplayed, {
          notificationId: payload.id,
          attributes: {
            source: 'local',
            style: effectiveStyle(payload),
            type: payload.type,
          },
        });
      } else if (result.error) {
        this.emitDeliveryError('show_local', result.error, payload.id);
      }
      return result;
    } catch (error) {
      const code = errorCode(error);
      this.emitDeliveryError('show_local', code, payload.id);
      return { displayed: false, deduped: false, error: code };
    }
  }

  /**
   * Schedules a local notification for the absolute instant `when`.
   * Scheduling the same payload id again replaces the pending notification.
   */
  async scheduleLocalNotification(
    payload: NotifyPayload,
    when: Date | number | string,
  ): Promise<boolean> {
    this.assertConfigured();
    const invalid = this.validatePayload(payload);
    if (invalid !== null) {
      this.emitDeliveryError('validate', invalid, payload.id);
      return false;
    }
    const scheduledAt = toDate(when);
    if (Number.isNaN(scheduledAt.getTime())) {
      this.emitDeliveryError('schedule_local', 'invalid_schedule_time', payload.id);
      return false;
    }
    const scheduledAtMs = scheduledAt.getTime();
    try {
      await this.bridge.scheduleLocalNotification({
        payload: payload as unknown as Record<string, unknown>,
        scheduled_at_ms: scheduledAtMs,
      });
    } catch (error) {
      this.emitDeliveryError(
        'schedule_local',
        errorCode(error),
        payload.id,
      );
      return false;
    }
    await this.inbox.addPayload(payload, { source: NotificationManagerInboxSource.local });
    const delayMs = Math.max(0, scheduledAtMs - this.clock().getTime());
    this.bus.emitNamed(NotificationManagerEventNames.notificationScheduled, {
      notificationId: payload.id,
      attributes: {
        scheduled_at_ms: scheduledAtMs,
        delay_ms: delayMs,
        type: payload.type,
      },
    });
    return true;
  }

  /** Cancels a pending scheduled notification with `id`. */
  async cancelLocalNotification(id: string): Promise<boolean> {
    this.assertConfigured();
    if (!id) {
      this.emitDeliveryError('cancel_local', 'invalid_id');
      return false;
    }
    try {
      await this.bridge.cancelLocalNotification(id);
    } catch (error) {
      this.emitDeliveryError('cancel_local', errorCode(error), id);
      return false;
    }
    this.bus.emitNamed(NotificationManagerEventNames.notificationScheduleCanceled, {
      notificationId: id,
      attributes: { scope: 'single' },
    });
    return true;
  }

  /** Cancels every pending local notification and displayed one. */
  async cancelAllLocalNotifications(): Promise<boolean> {
    this.assertConfigured();
    try {
      await this.bridge.cancelAllLocalNotifications();
    } catch (error) {
      this.emitDeliveryError('cancel_all_local', errorCode(error));
      return false;
    }
    this.bus.emitNamed(NotificationManagerEventNames.notificationScheduleCanceled, {
      attributes: { scope: 'all' },
    });
    return true;
  }

  /** Lists pending scheduled notifications, sorted by delivery time. */
  async getPendingLocalNotifications(): Promise<
    NotificationManagerPendingLocalNotification[]
  > {
    this.assertConfigured();
    try {
      const raw = await this.bridge.getPendingLocalNotifications();
      const result: NotificationManagerPendingLocalNotification[] = [];
      for (const entry of raw) {
        const payloadMap = asRecord(entry.payload);
        if (!payloadMap) continue;
        const parsed = parsePayload(payloadMap, this.options);
        if (!parsed.payload) continue;
        const ms =
          typeof entry.scheduled_at_ms === 'number'
            ? entry.scheduled_at_ms
            : 0;
        result.push({
          payload: parsed.payload,
          scheduledAt: new Date(ms),
        });
      }
      result.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
      return result;
    } catch (error) {
      this.emitDeliveryError('pending_list', errorCode(error));
      return [];
    }
  }

  // -------------------------------------------------------------------------
  // Android channels and badges
  // -------------------------------------------------------------------------

  async createNotificationChannel(
    channel: NotificationManagerNotificationChannel,
  ): Promise<boolean> {
    this.assertConfigured();
    try {
      await this.bridge.createNotificationChannel({
        ...channel,
        importance: (channel.importance ?? 'default') as NotificationManagerChannelImportance,
      });
      return true;
    } catch (error) {
      this.emitDeliveryError('create_channel', errorCode(error));
      return false;
    }
  }

  async deleteNotificationChannel(id: string): Promise<boolean> {
    this.assertConfigured();
    try {
      await this.bridge.deleteNotificationChannel(id);
      return true;
    } catch (error) {
      this.emitDeliveryError('delete_channel', errorCode(error));
      return false;
    }
  }

  async getNotificationChannels(): Promise<NotificationManagerNotificationChannel[]> {
    this.assertConfigured();
    try {
      return await this.bridge.getNotificationChannels();
    } catch (error) {
      this.emitDeliveryError('get_channels', errorCode(error));
      return [];
    }
  }

  async setBadgeCount(count: number): Promise<boolean> {
    this.assertConfigured();
    try {
      await this.bridge.setBadgeCount(Math.max(0, Math.trunc(count)));
      return true;
    } catch (error) {
      this.emitDeliveryError('badge_set', errorCode(error));
      return false;
    }
  }

  async getBadgeCount(): Promise<number> {
    this.assertConfigured();
    try {
      return await this.bridge.getBadgeCount();
    } catch (error) {
      this.emitDeliveryError('badge_get', errorCode(error));
      return 0;
    }
  }

  // -------------------------------------------------------------------------
  // Navigation adapters
  // -------------------------------------------------------------------------

  addNavigationAdapter(adapter: NotificationManagerNavigationAdapter): void {
    if (this.disposed) return;
    const navigation = this.navigationManager;
    if (navigation) {
      navigation.addAdapter(adapter);
    } else if (!this.pendingAdapters.includes(adapter)) {
      this.pendingAdapters.push(adapter);
    }
  }

  removeNavigationAdapter(adapter: NotificationManagerNavigationAdapter): void {
    const index = this.pendingAdapters.indexOf(adapter);
    if (index >= 0) this.pendingAdapters.splice(index, 1);
    this.navigationManager?.removeAdapter(adapter);
  }

  // -------------------------------------------------------------------------
  // Push transport wiring
  // -------------------------------------------------------------------------

  private subscribeTransport(transport: NotificationManagerPushTransport): void {
    try {
      this.cleanups.push(
        transport.onTokenRefresh((token) => {
          if (!token || token === this.tokenValue) return;
          this.tokenValue = token;
          this.bus.emitNamed(NotificationManagerEventNames.tokenRefreshed, {
            attributes: { token_length: token.length },
          });
        }),
      );
    } catch (error) {
      this.emitDeliveryError('token', errorCode(error));
    }
    try {
      this.cleanups.push(
        transport.onMessage((raw) => {
          void this.handleForegroundMessage(raw);
        }),
      );
    } catch (error) {
      this.emitDeliveryError('message', errorCode(error));
    }
    try {
      this.cleanups.push(
        transport.onMessageOpenedApp((raw) => {
          void this.handleRemoteOpen(raw, false);
        }),
      );
    } catch (error) {
      this.emitDeliveryError('message_opened', errorCode(error));
    }
  }

  private parseRemote(raw: FcmRemoteMessage): NotifyParseResult {
    return payloadFromFcm(raw, this.options);
  }

  private async handleForegroundMessage(raw: FcmRemoteMessage): Promise<void> {
    const result = this.parseRemote(raw);
    const payload = result.payload;
    if (!payload) {
      this.emitDeliveryError(
        'parse',
        result.errors[0]?.code ?? 'invalid_payload',
      );
      return;
    }
    if (isPayloadExpired(payload, this.clock())) {
      this.emitDeliveryError('expiry', NotificationManagerErrorCodes.payloadExpired, payload.id);
      return;
    }
    if (this.dedup && this.dedup.checkAndMark(`recv:${payload.id}`)) return;

    this.bus.emitNamed(NotificationManagerEventNames.notificationReceived, {
      notificationId: payload.id,
      attributes: {
        source: 'fcm',
        type: payload.type,
        style: effectiveStyle(payload),
        priority: payload.priority,
        has_image: payload.image !== undefined,
        action_count: payload.actions.length,
        warning_count: result.warnings.length,
      },
    });

    await this.inbox.addPayload(payload, { source: NotificationManagerInboxSource.fcm });

    const shownInApp =
      this.inAppController !== null &&
      this.inAppController.requestDisplay(payload);
    if (
      !shownInApp &&
      this.configValue?.showSystemNotificationInForeground === true
    ) {
      await this.showForegroundSystemNotification(payload);
    }
  }

  private async showForegroundSystemNotification(
    payload: NotifyPayload,
  ): Promise<void> {
    try {
      const result = await this.bridge.showLocalNotification({
        payload: payload as unknown as Record<string, unknown>,
      });
      if (result.displayed) {
        this.bus.emitNamed(NotificationManagerEventNames.notificationDisplayed, {
          notificationId: payload.id,
          attributes: { source: 'foreground_fallback', style: 'system' },
        });
      } else if (result.error) {
        this.emitDeliveryError('show_local', result.error, payload.id);
      }
    } catch (error) {
      this.emitDeliveryError('show_local', errorCode(error), payload.id);
    }
  }

  private async handleRemoteOpen(
    raw: FcmRemoteMessage,
    coldStart: boolean,
  ): Promise<void> {
    const result = this.parseRemote(raw);
    const payload = result.payload;
    if (!payload) {
      this.emitDeliveryError(
        'parse',
        result.errors[0]?.code ?? 'invalid_payload',
      );
      return;
    }
    await this.processClick(payload, { via: 'remote', coldStart });
  }

  private async handleNativeEvent(event: NotificationManagerNativeEvent): Promise<void> {
    switch (event.type) {
      case 'notification_tap': {
        const payloadMap = asRecord(event.payload);
        if (!payloadMap) {
          this.emitDeliveryError('native_event', 'missing_payload');
          return;
        }
        const parsed = parsePayload(payloadMap, this.options);
        const payload = parsed.payload;
        if (!payload) {
          this.emitDeliveryError(
            'native_event',
            parsed.errors[0]?.code ?? 'invalid_payload',
            typeof event.notification_id === 'string'
              ? event.notification_id
              : undefined,
          );
          return;
        }
        const actionId =
          typeof event.action_id === 'string' && event.action_id.length > 0
            ? event.action_id
            : undefined;
        await this.processClick(payload, {
          actionId,
          via: event.from_local === true ? 'local' : 'remote',
          coldStart: event.cold_start === true,
        });
        break;
      }
      case 'notification_dismissed': {
        const id =
          typeof event.notification_id === 'string'
            ? event.notification_id
            : undefined;
        const fromLocal = event.from_local === true;
        if (id && this.wasTappedRecently(id)) return;
        this.bus.emitNamed(NotificationManagerEventNames.notificationDismissed, {
          notificationId: id,
          attributes: { source: fromLocal ? 'local' : 'remote' },
        });
        break;
      }
      case 'audio_state': {
        const state = asRecord(event.state);
        if (state && this.audioController) {
          this.audioController.handleNativeState(state);
        }
        break;
      }
    }
  }

  /** Shared click pipeline for local taps, remote opens and in-app clicks. */
  private async processClick(
    payload: NotifyPayload,
    options: { actionId?: string; via: string; coldStart: boolean },
  ): Promise<void> {
    const { actionId, via, coldStart } = options;
    if (this.dedup) {
      const key =
        actionId === undefined
          ? `click:${payload.id}`
          : `click:${payload.id}:${actionId}`;
      if (this.dedup.checkAndMark(key)) return;
    }
    this.recordTap(payload.id);

    try {
      await this.inbox.addPayload(payload, {
        source: via === 'local' ? NotificationManagerInboxSource.local : NotificationManagerInboxSource.fcm,
      });
      await this.inbox.markRead(payload.id);
    } catch {
      // Inbox failures never block click handling.
    }

    if (actionId !== undefined) {
      this.bus.emitNamed(NotificationManagerEventNames.notificationActionClicked, {
        notificationId: payload.id,
        attributes: { source: via, action_id: actionId, cold_start: coldStart },
      });
    } else if (coldStart) {
      this.bus.emitNamed(NotificationManagerEventNames.notificationOpened, {
        notificationId: payload.id,
        attributes: { source: via, cold_start: true },
      });
    } else {
      this.bus.emitNamed(NotificationManagerEventNames.notificationClicked, {
        notificationId: payload.id,
        attributes: { source: via, cold_start: false },
      });
    }

    const target = this.navigationTarget(payload, actionId);
    if (target && (target.route || target.deep_link)) {
      void this.navigationManager?.dispatch(target, {
        notificationId: payload.id,
        actionId,
      });
    }
  }

  private navigationTarget(
    payload: NotifyPayload,
    actionId: string | undefined,
  ): NotifyNavigation | undefined {
    if (actionId !== undefined) {
      for (const action of payload.actions as NotifyAction[]) {
        if (action.id === actionId) {
          return action.navigation ?? payload.navigation;
        }
      }
    }
    return payload.navigation;
  }

  private recordTap(id: string): void {
    const now = this.clock().getTime();
    this.recentTaps.set(id, now);
    if (this.recentTaps.size > 100) {
      for (const [key, at] of this.recentTaps) {
        if (now - at > NotificationManager.TAP_DISMISS_WINDOW_MS) this.recentTaps.delete(key);
      }
    }
  }

  private wasTappedRecently(id: string): boolean {
    const at = this.recentTaps.get(id);
    if (at === undefined) return false;
    if (this.clock().getTime() - at <= NotificationManager.TAP_DISMISS_WINDOW_MS) {
      return true;
    }
    this.recentTaps.delete(id);
    return false;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private assertConfigured(): void {
    if (!this.configValue) {
      throw new Error(
        'NotificationManager is not configured. Call await notificationManager.configure(...) first.',
      );
    }
  }

  private require<T>(value: T | null, name: string): T {
    if (value === null) {
      throw new Error(
        `NotificationManager.${name} is not available before configure() is called.`,
      );
    }
    return value;
  }

  private validatePayload(payload: NotifyPayload): string | null {
    let result: NotifyParseResult;
    try {
      result = parsePayload(
        (payload as unknown as { toJSON?: () => unknown }).toJSON
          ? (payload as unknown as { toJSON: () => unknown }).toJSON()
          : payload,
        this.options,
      );
    } catch {
      return 'invalid_payload';
    }
    if (result.payload) return null;
    return result.errors[0]?.code ?? 'invalid_payload';
  }

  private emitDeliveryError(
    stage: string,
    code: string,
    notificationId?: string,
  ): void {
    this.bus.emitNamed(NotificationManagerEventNames.notificationDeliveryError, {
      notificationId,
      attributes: { stage, error_code: code },
    });
  }

  /** Releases subscriptions, controllers and resources. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        // Ignore teardown failures.
      }
    }
    try {
      await this.transportInstance?.dispose();
    } catch {
      // Ignore transport teardown failures.
    }
    this.fiamController.detach();
    this.fiamBackend = null;
    this.inAppController?.dispose();
    this.audioController?.dispose();
    this.navigationManager?.dispose();
    this.inboxManager?.dispose();
    this.bus.dispose();
  }
}

// Re-exported for convenience in app code importing from the main module only.
export type { NotificationManagerInAppConfig };
export { msToIso };
