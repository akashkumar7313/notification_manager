import type { FcmRemoteMessage } from 'notification-manager-protocol';

import type { NotificationManagerPermissionStatus } from './types';

/** Error raised by a push transport, tagged with the lifecycle stage. */
export class NotificationManagerTransportError extends Error {
  constructor(
    public readonly stage: string,
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? `NotificationManager transport error at ${stage}: ${code}`);
    this.name = 'NotificationManagerTransportError';
  }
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
  onTokenRefresh(
    messaging: unknown,
    listener: (token: string) => void,
  ): NotificationManagerUnsubscribe;
  onMessage(
    messaging: unknown,
    listener: (message: FcmRemoteMessage) => void,
  ): NotificationManagerUnsubscribe;
  onNotificationOpenedApp(
    messaging: unknown,
    listener: (message: FcmRemoteMessage) => void,
  ): NotificationManagerUnsubscribe;
  getInitialNotification(messaging: unknown): Promise<FcmRemoteMessage | null>;
  requestPermission(
    messaging: unknown,
  ): Promise<{ authorizationStatus: number }>;
  hasPermission(
    messaging: unknown,
  ): Promise<number>;
  AuthorizationStatus: {
    NOT_DETERMINED: number;
    DENIED: number;
    AUTHORIZED: number;
    PROVISIONAL: number;
    EPHEMERAL: number;
  };
};

function loadModule(name: string): Record<string, unknown> | null {
  try {
    // Optional peer dependency: resolved lazily so the SDK works without it.
    const mod = require(name) as Record<string, unknown>;
    return mod && typeof mod === 'object' ? mod : null;
  } catch {
    return null;
  }
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  return error instanceof Error ? error.name : 'unknown_error';
}

/**
 * Default push transport backed by `@react-native-firebase/messaging`.
 *
 * Both `@react-native-firebase/app` and `@react-native-firebase/messaging`
 * are optional peer dependencies. The transport reports missing packages or
 * missing native configuration as [NotificationManagerTransportError] values so the SDK
 * keeps working for local notifications, in-app UI, inbox and audio.
 */
export class FirebaseMessagingTransport implements NotificationManagerPushTransport {
  private messaging: unknown = null;
  private module: MessagingModule | null = null;
  private unsubscribers: NotificationManagerUnsubscribe[] = [];

  /** `options.module` is a test seam for injecting a messaging module. */
  constructor(
    private readonly options: {
      module?: MessagingModule;
      app?: unknown;
    } = {},
  ) {}

  async initialize(): Promise<void> {
    try {
      let messagingModule: MessagingModule | null;
      if (this.options.module) {
        messagingModule = this.options.module;
      } else {
        const appModule = loadModule('@react-native-firebase/app');
        messagingModule = loadModule(
          '@react-native-firebase/messaging',
        ) as unknown as MessagingModule | null;
        if (!appModule || !messagingModule) {
          throw new NotificationManagerTransportError(
            'firebase_init',
            'firebase_unavailable',
          );
        }
      }
      this.module = messagingModule;
      this.messaging = messagingModule.getMessaging(this.options.app);
    } catch (error) {
      if (error instanceof NotificationManagerTransportError) throw error;
      throw new NotificationManagerTransportError('firebase_init', errorCode(error));
    }
  }

  private requireMessaging(): { module: MessagingModule; messaging: unknown } {
    if (!this.module || !this.messaging) {
      throw new NotificationManagerTransportError('firebase_init', 'not_initialized');
    }
    return { module: this.module, messaging: this.messaging };
  }

  async getToken(): Promise<string | null> {
    const { module, messaging } = this.requireMessaging();
    try {
      const token = await module.getToken(messaging);
      return typeof token === 'string' && token.length > 0 ? token : null;
    } catch (error) {
      throw new NotificationManagerTransportError('token', errorCode(error));
    }
  }

  onTokenRefresh(listener: (token: string) => void): NotificationManagerUnsubscribe {
    const { module, messaging } = this.requireMessaging();
    const unsubscribe = module.onTokenRefresh(messaging, (token) => {
      if (typeof token === 'string' && token.length > 0) listener(token);
    });
    this.track(unsubscribe);
    return unsubscribe;
  }

  onMessage(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe {
    const { module, messaging } = this.requireMessaging();
    const unsubscribe = module.onMessage(messaging, (message) => {
      if (message && typeof message === 'object') listener(message);
    });
    this.track(unsubscribe);
    return unsubscribe;
  }

  onMessageOpenedApp(
    listener: (raw: FcmRemoteMessage) => void,
  ): NotificationManagerUnsubscribe {
    const { module, messaging } = this.requireMessaging();
    const unsubscribe = module.onNotificationOpenedApp(messaging, (message) => {
      if (message && typeof message === 'object') listener(message);
    });
    this.track(unsubscribe);
    return unsubscribe;
  }

  async getInitialMessage(): Promise<FcmRemoteMessage | null> {
    const { module, messaging } = this.requireMessaging();
    try {
      const message = await module.getInitialNotification(messaging);
      return message && typeof message === 'object' ? message : null;
    } catch (error) {
      throw new NotificationManagerTransportError('initial_message', errorCode(error));
    }
  }

  async requestPermission(): Promise<NotificationManagerPermissionStatus> {
    const { module, messaging } = this.requireMessaging();
    try {
      const settings = await module.requestPermission(messaging);
      return mapAuthorizationStatus(module, settings.authorizationStatus);
    } catch (error) {
      throw new NotificationManagerTransportError('permission', errorCode(error));
    }
  }

  async getPermissionStatus(): Promise<NotificationManagerPermissionStatus> {
    const { module, messaging } = this.requireMessaging();
    try {
      return mapAuthorizationStatus(module, await module.hasPermission(messaging));
    } catch (error) {
      throw new NotificationManagerTransportError('permission', errorCode(error));
    }
  }

  private track(unsubscribe: NotificationManagerUnsubscribe): void {
    this.unsubscribers.push(unsubscribe);
  }

  async dispose(): Promise<void> {
    for (const unsubscribe of this.unsubscribers) {
      try {
        unsubscribe();
      } catch {
        // Ignore listener teardown failures.
      }
    }
    this.unsubscribers = [];
    this.messaging = null;
    this.module = null;
  }
}

function mapAuthorizationStatus(
  module: MessagingModule,
  status: number,
): NotificationManagerPermissionStatus {
  const map = module.AuthorizationStatus;
  if (!map) return 'denied';
  if (status === map.AUTHORIZED || status === map.EPHEMERAL) return 'granted';
  if (status === map.PROVISIONAL) return 'provisional';
  if (status === map.NOT_DETERMINED) return 'not_determined';
  return 'denied';
}

// ---------------------------------------------------------------------------
// Firebase In-App Messaging (separate from Notification Manager custom in-app UI)
// ---------------------------------------------------------------------------

export type NotificationManagerFIAMEventType =
  | 'impression'
  | 'clicked'
  | 'dismissed'
  | 'display_error';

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

type FiamModule = {
  getInAppMessaging(app?: unknown): unknown;
  triggerEvent(messaging: unknown, eventId: string): Promise<null>;
  setMessagesDisplaySuppressed(
    messaging: unknown,
    suppressed: boolean,
  ): Promise<null>;
  setAutomaticDataCollectionEnabled(
    messaging: unknown,
    enabled: boolean,
  ): Promise<null>;
};

export class FirebaseFIAMBackend implements NotificationManagerFIAMBackend {
  private fiam: unknown = null;
  private module: FiamModule | null = null;

  async initialize(): Promise<void> {
    const module = loadModule('@react-native-firebase/in-app-messaging') as
      | FiamModule
      | null;
    const appModule = loadModule('@react-native-firebase/app');
    if (!module || !appModule) {
      throw new NotificationManagerTransportError('fiam', 'fiam_unavailable');
    }
    this.module = module;
    try {
      this.fiam = module.getInAppMessaging();
    } catch (error) {
      throw new NotificationManagerTransportError('fiam', errorCode(error));
    }
  }

  private requireFiam(): { module: FiamModule; fiam: unknown } {
    if (!this.module || !this.fiam) {
      throw new NotificationManagerTransportError('fiam', 'fiam_not_initialized');
    }
    return { module: this.module, fiam: this.fiam };
  }

  async triggerEvent(eventName: string): Promise<void> {
    const { module, fiam } = this.requireFiam();
    await module.triggerEvent(fiam, eventName);
  }

  async setMessagesSuppressed(suppressed: boolean): Promise<void> {
    const { module, fiam } = this.requireFiam();
    await module.setMessagesDisplaySuppressed(fiam, suppressed);
  }

  async setAutomaticDataCollectionEnabled(enabled: boolean): Promise<void> {
    const { module, fiam } = this.requireFiam();
    await module.setAutomaticDataCollectionEnabled(fiam, enabled);
  }

  dispose(): void {
    this.fiam = null;
    this.module = null;
  }
}

// Re-exported for callers that want to import everything from one module.
export type { NotificationManagerPermissionStatus };
