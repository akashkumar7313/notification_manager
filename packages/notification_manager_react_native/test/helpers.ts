import {
  NotificationManagerInboxSource,
  type NotificationManagerPriorityValue,
  NotificationManagerSound,
  type NotifyPayload,
} from 'notification-manager-protocol';

export function makePayload(overrides: Partial<NotifyPayload> = {}): NotifyPayload {
  return {
    schema_version: '1.0',
    id: 'order_123',
    type: 'order',
    title: 'Order shipped',
    body: 'Your order is on its way',
    data: {},
    actions: [],
    category: 'orders',
    priority: 'normal' as NotificationManagerPriorityValue,
    sound: NotificationManagerSound.defaultSound,
    vibration: true,
    ...overrides,
  };
}

export function makeFcm(
  payload: NotifyPayload,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    messageId: 'msg-1',
    data: { notification_manager_payload: JSON.stringify(payload) },
    ...extra,
  };
}

export { NotificationManagerInboxSource };

import type { FcmRemoteMessage } from 'notification-manager-protocol';
import type {
  NotificationManagerPushTransport,
  NotificationManagerUnsubscribe,
} from '../src/push';
import type { NotificationManagerPermissionStatus } from '../src/types';

/** Test transport with manual event emission. */
export class FakeTransport implements NotificationManagerPushTransport {
  initialized = false;
  disposed = false;
  token: string | null = 'fake-token-123';
  permission: NotificationManagerPermissionStatus = 'granted';
  initialMessage: FcmRemoteMessage | null = null;
  initializeError: Error | null = null;
  tokenError: Error | null = null;
  permissionError: Error | null = null;
  private tokenListeners = new Set<(token: string) => void>();
  private messageListeners = new Set<(raw: FcmRemoteMessage) => void>();
  private openListeners = new Set<(raw: FcmRemoteMessage) => void>();

  async initialize(): Promise<void> {
    this.initialized = true;
    if (this.initializeError) throw this.initializeError;
  }

  async getToken(): Promise<string | null> {
    if (this.tokenError) throw this.tokenError;
    return this.token;
  }

  onTokenRefresh(listener: (token: string) => void): NotificationManagerUnsubscribe {
    this.tokenListeners.add(listener);
    return () => this.tokenListeners.delete(listener);
  }

  onMessage(listener: (raw: FcmRemoteMessage) => void): NotificationManagerUnsubscribe {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onMessageOpenedApp(
    listener: (raw: FcmRemoteMessage) => void,
  ): NotificationManagerUnsubscribe {
    this.openListeners.add(listener);
    return () => this.openListeners.delete(listener);
  }

  async getInitialMessage(): Promise<FcmRemoteMessage | null> {
    return this.initialMessage;
  }

  async requestPermission(): Promise<NotificationManagerPermissionStatus> {
    if (this.permissionError) throw this.permissionError;
    return this.permission;
  }

  dispose(): void {
    this.disposed = true;
  }

  emitMessage(raw: FcmRemoteMessage): void {
    for (const listener of [...this.messageListeners]) listener(raw);
  }

  emitOpened(raw: FcmRemoteMessage): void {
    for (const listener of [...this.openListeners]) listener(raw);
  }

  emitToken(token: string): void {
    for (const listener of [...this.tokenListeners]) listener(token);
  }
}

export async function flushAsync(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

export function fakeClock(start = '2026-01-01T00:00:00.000Z'): {
  now: () => Date;
  advance: (ms: number) => void;
  set: (iso: string) => void;
} {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
    set: (iso: string) => {
      current = new Date(iso).getTime();
    },
  };
}
