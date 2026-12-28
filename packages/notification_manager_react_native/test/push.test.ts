import { NotificationManagerEventNames } from 'notification-manager-protocol';

import { NotificationManagerEventBus } from '../src/events';
import { NotificationManagerFIAM } from '../src/fiam';
import {
  FirebaseMessagingTransport,
  NotificationManagerTransportError,
  type NotificationManagerFIAMBackend,
  type NotificationManagerFIAMEvent,
} from '../src/push';

const AUTH = {
  NOT_DETERMINED: -1,
  DENIED: 0,
  AUTHORIZED: 1,
  PROVISIONAL: 2,
  EPHEMERAL: 3,
};

function createMessagingModule() {
  const unsubscribes: jest.Mock[] = [];
  const listeners: {
    token?: (token: string) => void;
    message?: (message: Record<string, unknown>) => void;
    opened?: (message: Record<string, unknown>) => void;
  } = {};
  let token: string | null = 'fcm-token';
  let status = AUTH.AUTHORIZED;
  let initial: Record<string, unknown> | null = null;
  const fail = { getToken: null as Error | null, permission: null as Error | null, initial: null as Error | null };

  const module = {
    AuthorizationStatus: AUTH,
    getMessaging: jest.fn((app?: unknown) => ({ app })),
    getToken: jest.fn(async () => {
      if (fail.getToken) throw fail.getToken;
      return token as string;
    }),
    onTokenRefresh: jest.fn((_m: unknown, cb: (token: string) => void) => {
      listeners.token = cb;
      const unsub = jest.fn();
      unsubscribes.push(unsub);
      return unsub;
    }),
    onMessage: jest.fn((_m: unknown, cb: (message: Record<string, unknown>) => void) => {
      listeners.message = cb;
      const unsub = jest.fn();
      unsubscribes.push(unsub);
      return unsub;
    }),
    onNotificationOpenedApp: jest.fn(
      (_m: unknown, cb: (message: Record<string, unknown>) => void) => {
        listeners.opened = cb;
        const unsub = jest.fn();
        unsubscribes.push(unsub);
        return unsub;
      },
    ),
    getInitialNotification: jest.fn(async () => {
      if (fail.initial) throw fail.initial;
      return initial;
    }),
    requestPermission: jest.fn(async () => {
      if (fail.permission) throw fail.permission;
      return { authorizationStatus: status };
    }),
    hasPermission: jest.fn(async () => status),
  };
  // Give access to internals for the tests.
  const api = {
    module,
    listeners,
    unsubscribes,
    setToken: (value: string | null) => {
      token = value;
    },
    setStatus: (value: number) => {
      status = value;
    },
    setInitial: (value: Record<string, unknown> | null) => {
      initial = value;
    },
    fail,
  };
  return api;
}

describe('FirebaseMessagingTransport', () => {
  test('initialises with the injected module and exposes token and listeners', async () => {
    const mock = createMessagingModule();
    const transport = new FirebaseMessagingTransport({
      module: mock.module as never,
      app: { name: 'test-app' },
    });
    await transport.initialize();
    expect(mock.module.getMessaging).toHaveBeenCalledWith({ name: 'test-app' });
    expect(await transport.getToken()).toBe('fcm-token');

    mock.setToken('');
    expect(await transport.getToken()).toBeNull();
    mock.setToken('fcm-token');

    const tokens: string[] = [];
    const messages: Record<string, unknown>[] = [];
    const opens: Record<string, unknown>[] = [];
    transport.onTokenRefresh((t) => tokens.push(t));
    transport.onMessage((m) => messages.push(m as never));
    transport.onMessageOpenedApp((m) => opens.push(m as never));
    mock.listeners.token!('new-token');
    mock.listeners.token!('');
    mock.listeners.message!({ messageId: 'm1' });
    mock.listeners.message!(null as never);
    mock.listeners.opened!({ messageId: 'm2' });
    expect(tokens).toEqual(['new-token']);
    expect(messages).toEqual([{ messageId: 'm1' }]);
    expect(opens).toEqual([{ messageId: 'm2' }]);

    await transport.dispose();
    for (const unsub of mock.unsubscribes) expect(unsub).toHaveBeenCalledTimes(1);
    // Calls after dispose fail with a tagged error.
    await expect(transport.getToken()).rejects.toMatchObject({
      name: 'NotificationManagerTransportError',
      stage: 'firebase_init',
      code: 'not_initialized',
    });
  });

  test('maps permission statuses', async () => {
    const mock = createMessagingModule();
    const transport = new FirebaseMessagingTransport({ module: mock.module as never });
    await transport.initialize();
    mock.setStatus(AUTH.AUTHORIZED);
    expect(await transport.requestPermission()).toBe('granted');
    expect(await transport.getPermissionStatus()).toBe('granted');
    mock.setStatus(AUTH.PROVISIONAL);
    expect(await transport.requestPermission()).toBe('provisional');
    mock.setStatus(AUTH.NOT_DETERMINED);
    expect(await transport.getPermissionStatus()).toBe('not_determined');
    mock.setStatus(AUTH.EPHEMERAL);
    expect(await transport.getPermissionStatus()).toBe('granted');
    mock.setStatus(AUTH.DENIED);
    expect(await transport.requestPermission()).toBe('denied');
    await transport.dispose();
  });

  test('initial notification returns the message or null', async () => {
    const mock = createMessagingModule();
    const transport = new FirebaseMessagingTransport({ module: mock.module as never });
    await transport.initialize();
    expect(await transport.getInitialMessage()).toBeNull();
    mock.setInitial({ messageId: 'cold' });
    expect(await transport.getInitialMessage()).toEqual({ messageId: 'cold' });
    await transport.dispose();
  });

  test('tags errors with lifecycle stages and codes', async () => {
    const mock = createMessagingModule();
    const transport = new FirebaseMessagingTransport({ module: mock.module as never });
    await transport.initialize();
    const firebaseError = Object.assign(new Error('denied'), { code: 'messaging/permission-blocked' });
    mock.fail.getToken = firebaseError;
    mock.fail.permission = firebaseError;
    mock.fail.initial = firebaseError;
    await expect(transport.getToken()).rejects.toMatchObject({
      stage: 'token',
      code: 'messaging/permission-blocked',
    });
    await expect(transport.requestPermission()).rejects.toMatchObject({
      stage: 'permission',
      code: 'messaging/permission-blocked',
    });
    await expect(transport.getInitialMessage()).rejects.toMatchObject({
      stage: 'initial_message',
      code: 'messaging/permission-blocked',
    });
    expect(firebaseError).toBeInstanceOf(Error);
    await transport.dispose();
  });

  test('missing optional Firebase packages produce a non-fatal transport error', async () => {
    const transport = new FirebaseMessagingTransport();
    await expect(transport.initialize()).rejects.toBeInstanceOf(NotificationManagerTransportError);
    await expect(transport.initialize()).rejects.toMatchObject({
      stage: 'firebase_init',
      code: 'firebase_unavailable',
    });
  });
});

describe('NotificationManagerFIAM', () => {
  function fakeBackend(events: NotificationManagerFIAMEvent[] = []) {
    let listener: ((event: NotificationManagerFIAMEvent) => void) | null = null;
    const calls: string[] = [];
    const backend: NotificationManagerFIAMBackend & {
      emit: (event: NotificationManagerFIAMEvent) => void;
      calls: string[];
      failNext: Error | null;
      disposed: boolean;
    } = {
      calls,
      failNext: null,
      disposed: false,
      events: (cb) => {
        listener = cb;
        return () => {
          listener = null;
        };
      },
      async triggerEvent(name) {
        calls.push(`trigger:${name}`);
        if (backend.failNext) {
          const error = backend.failNext;
          backend.failNext = null;
          throw error;
        }
      },
      async setMessagesSuppressed(suppressed) {
        calls.push(`suppress:${suppressed}`);
        if (backend.failNext) throw backend.failNext;
      },
      async setAutomaticDataCollectionEnabled(enabled) {
        calls.push(`auto:${enabled}`);
        if (backend.failNext) throw backend.failNext;
      },
      dispose() {
        backend.disposed = true;
      },
      emit(event) {
        listener?.(event);
      },
    };
    for (const e of events) backend.emit(e);
    return backend;
  }

  test('trigger, suppress and auto-data delegate and validate event names', async () => {
    const bus = new NotificationManagerEventBus();
    const backend = fakeBackend();
    const fiam = new NotificationManagerFIAM({ events: bus, backend });
    expect(fiam.isAvailable).toBe(true);
    expect(await fiam.triggerEvent('purchase_completed')).toBe(true);
    expect(await fiam.setMessagesSuppressed(true)).toBe(true);
    expect(await fiam.setAutomaticDataCollectionEnabled(false)).toBe(true);
    expect(backend.calls).toEqual([
      'trigger:purchase_completed',
      'suppress:true',
      'auto:false',
    ]);
    const sent = bus.recent.filter((e) => e.name === NotificationManagerEventNames.fiamTriggerSent);
    expect(sent).toHaveLength(1);
    expect(sent[0].attributes).toEqual({ event_name: 'purchase_completed' });

    expect(await fiam.triggerEvent('bad event name!')).toBe(false);
    expect(await fiam.triggerEvent('')).toBe(false);
    const errors = bus.recent.filter(
      (e) => e.name === NotificationManagerEventNames.notificationDeliveryError,
    );
    expect(errors[0].attributes).toMatchObject({
      stage: 'trigger',
      error_code: 'invalid_event_name',
    });

    backend.failNext = Object.assign(new Error('nope'), { code: 'fiam/no-app' });
    expect(await fiam.triggerEvent('valid_event')).toBe(false);
    expect(
      bus.recent
        .filter((e) => e.name === NotificationManagerEventNames.notificationDeliveryError)
        .pop()?.attributes,
    ).toMatchObject({ stage: 'trigger', error_code: 'fiam/no-app' });
    backend.failNext = new Error('x');
    expect(await fiam.setMessagesSuppressed(false)).toBe(false);
    expect(await fiam.setAutomaticDataCollectionEnabled(true)).toBe(false);
    expect(
      bus.recent
        .filter((e) => e.name === NotificationManagerEventNames.notificationDeliveryError)
        .pop()?.attributes,
    ).toMatchObject({ stage: 'auto_data_collection', error_code: 'Error' });
  });

  test('unavailable FIAM reports errors instead of throwing', async () => {
    const bus = new NotificationManagerEventBus();
    const fiam = new NotificationManagerFIAM({ events: bus });
    expect(fiam.isAvailable).toBe(false);
    expect(await fiam.triggerEvent('some_event')).toBe(false);
    expect(await fiam.setMessagesSuppressed(true)).toBe(false);
    expect(await fiam.setAutomaticDataCollectionEnabled(true)).toBe(false);
    const errors = bus.recent.filter(
      (e) => e.name === NotificationManagerEventNames.notificationDeliveryError,
    );
    expect(errors.map((e) => e.attributes.error_code)).toEqual([
      'fiam_unavailable',
      'fiam_unavailable',
      'fiam_unavailable',
    ]);
  });

  test('forwards lifecycle events with campaign metadata', async () => {
    const bus = new NotificationManagerEventBus();
    const backend = fakeBackend();
    const fiam = new NotificationManagerFIAM({ events: bus, backend });
    expect(fiam.isAvailable).toBe(true);
    backend.emit({ type: 'impression', campaignId: 'c1', isTestMessage: true });
    backend.emit({ type: 'clicked', campaignId: 'c1', actionUrl: 'https://example.com' });
    backend.emit({ type: 'dismissed', campaignId: 'c2', dismissType: 'auto' });
    backend.emit({ type: 'display_error', campaignId: '', errorMessage: 'image_failed' });

    const impression = bus.recent.find((e) => e.name === NotificationManagerEventNames.inAppMessageImpression);
    expect(impression?.attributes).toEqual({
      source: 'fiam',
      campaign_id: 'c1',
      test_message: true,
    });
    const clicked = bus.recent.find((e) => e.name === NotificationManagerEventNames.inAppMessageClicked);
    expect(clicked?.attributes).toEqual({
      source: 'fiam',
      campaign_id: 'c1',
      has_action_url: true,
    });
    const dismissed = bus.recent.find((e) => e.name === NotificationManagerEventNames.inAppMessageDismissed);
    expect(dismissed?.attributes).toEqual({
      source: 'fiam',
      campaign_id: 'c2',
      reason: 'auto',
    });
    const displayError = bus.recent.find(
      (e) => e.name === NotificationManagerEventNames.inAppMessageDisplayError,
    );
    expect(displayError?.attributes).toEqual({
      source: 'fiam',
      error_type: 'image_failed',
    });
  });

  test('detach disposes the backend and ignores duplicate attach', async () => {
    const bus = new NotificationManagerEventBus();
    const first = fakeBackend();
    const second = fakeBackend();
    const fiam = new NotificationManagerFIAM({ events: bus, backend: first });
    fiam.attach(second);
    await fiam.triggerEvent('evt');
    expect(first.calls).toEqual(['trigger:evt']);
    expect(second.calls).toEqual([]);
    fiam.detach();
    expect(first.disposed).toBe(true);
    expect(fiam.isAvailable).toBe(false);
  });
});
