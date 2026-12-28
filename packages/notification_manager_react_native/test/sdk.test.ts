import {
  NotificationManagerEventNames,
  type NotificationManagerEvent,
} from 'notification-manager-protocol';

import {
  InMemoryNativeBridge,
  NotificationManager,
  NotificationManagerMemoryInboxStore,
  type NotificationManagerNavigationAdapter,
} from '../src';
import {
  FakeTransport,
  fakeClock,
  flushAsync,
  makeFcm,
  makePayload,
} from './helpers';

function eventsOf(notificationManager: NotificationManager, name: string): NotificationManagerEvent[] {
  return notificationManager.events.recent.filter((event) => event.name === name);
}

function createSdk(
  overrides: {
    bridge?: InMemoryNativeBridge;
    transport?: FakeTransport | null;
    clock?: () => Date;
  } = {},
) {
  const bridge = overrides.bridge ?? new InMemoryNativeBridge();
  const transport = overrides.transport;
  const clock = overrides.clock ?? fakeClock().now;
  const notificationManager = new NotificationManager({
    bridge,
    inboxStore: new NotificationManagerMemoryInboxStore(),
    clock,
    tokenTimeoutMs: 200,
    ...(transport !== undefined ? { transport } : {}),
  });
  return { notificationManager, bridge, clock };
}

describe('NotificationManager core', () => {
  test('configure emits sdk_initialized with native state', async () => {
    const { notificationManager } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false });
    expect(notificationManager.isConfigured).toBe(true);
    const initialized = eventsOf(notificationManager, NotificationManagerEventNames.sdkInitialized);
    expect(initialized).toHaveLength(1);
    expect(initialized[0].attributes).toMatchObject({
      platform: 'react_native',
      native: true,
      push: false,
      inbox: true,
    });
    await notificationManager.dispose();
  });

  test('configure rejects a second call and accessors throw before configure', async () => {
    const { notificationManager } = createSdk();
    expect(() => notificationManager.inbox).toThrow(/not available before configure/);
    await notificationManager.configure({ firebaseEnabled: false });
    await expect(notificationManager.configure({ firebaseEnabled: false })).rejects.toThrow(
      /already configured/,
    );
    await notificationManager.dispose();
  });

  test('native init failure is reported and local SDK still configures', async () => {
    const bridge = new InMemoryNativeBridge();
    bridge.initialize = async () => {
      const error = new Error('boom') as Error & { code: string };
      error.code = 'native_init_failed';
      throw error;
    };
    bridge.showLocalNotification = async () => {
      throw new Error('native engine unavailable');
    };
    const { notificationManager } = createSdk({ bridge });
    await notificationManager.configure({ firebaseEnabled: false });
    expect(notificationManager.isConfigured).toBe(true);
    const errors = eventsOf(
      notificationManager,
      NotificationManagerEventNames.notificationDeliveryError,
    );
    expect(errors[0].attributes).toMatchObject({
      stage: 'native_init',
      error_code: 'native_init_failed',
    });
    const init = eventsOf(notificationManager, NotificationManagerEventNames.sdkInitialized)[0];
    expect(init.attributes.native).toBe(false);
    // Local notification attempts fail gracefully.
    const result = await notificationManager.showLocalNotification(makePayload());
    expect(result.displayed).toBe(false);
    await notificationManager.dispose();
  });

  test('cold-start native tap is handled after sdk_initialized and marks inbox read', async () => {
    const payload = makePayload({
      id: 'cold_1',
      actions: [{ id: 'track', title: 'Track order', destructive: false }],
    });
    const bridge = new InMemoryNativeBridge();
    bridge.initialNotification = {
      type: 'notification_tap',
      payload: payload as unknown as Record<string, unknown>,
      action_id: 'track',
      notification_id: 'cold_1',
      from_local: true,
      cold_start: true,
    };
    const { notificationManager } = createSdk({ bridge });
    await notificationManager.configure({ firebaseEnabled: false });

    const names = notificationManager.events.recent.map((event) => event.name);
    expect(names.indexOf(NotificationManagerEventNames.sdkInitialized)).toBeLessThan(
      names.indexOf(NotificationManagerEventNames.notificationActionClicked),
    );
    const clicked = eventsOf(
      notificationManager,
      NotificationManagerEventNames.notificationActionClicked,
    )[0];
    expect(clicked.attributes).toMatchObject({
      source: 'local',
      action_id: 'track',
      cold_start: true,
    });
    expect(notificationManager.inbox.itemById('cold_1')?.read).toBe(true);
    expect(notificationManager.inbox.itemById('cold_1')?.source).toBe('local');
    await notificationManager.dispose();
  });

  test('foreground remote message: parse, event, inbox and in-app display', async () => {
    const transport = new FakeTransport();
    const { notificationManager, bridge } = createSdk({ transport });
    await notificationManager.configure({ firebaseEnabled: true });
    expect(notificationManager.pushAvailable).toBe(true);
    expect(notificationManager.deviceToken).toBe('fake-token-123');
    // The in-app controller only displays while a host is mounted.
    notificationManager.inApp.attachHost();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.tokenGenerated)[0].attributes).toEqual({
      token_length: 'fake-token-123'.length,
    });

    const payload = makePayload({
      id: 'promo_1',
      type: 'promo',
      title: 'Sale',
      body: '50% off',
    });
    transport.emitMessage(makeFcm(payload) as never);
    await flushAsync();

    const received = eventsOf(notificationManager, 'notification_received');
    expect(received).toHaveLength(1);
    expect(received[0].attributes).toMatchObject({
      source: 'fcm',
      type: 'promo',
      style: 'promo',
      has_image: false,
    });
    expect(notificationManager.inbox.itemById('promo_1')?.source).toBe('fcm');
    expect(notificationManager.inApp.currentMessage?.payload.id).toBe('promo_1');
    // In-app took precedence: no system notification shown.
    expect(
      eventsOf(notificationManager, NotificationManagerEventNames.notificationDisplayed),
    ).toHaveLength(0);

    // Duplicate delivery is deduplicated within the dedup window.
    transport.emitMessage(makeFcm(payload) as never);
    await flushAsync();
    expect(eventsOf(notificationManager, 'notification_received')).toHaveLength(1);
    expect(bridge.calls.filter((c) => c.method === 'showLocalNotification')).toHaveLength(0);
    await notificationManager.dispose();
  });

  test('foreground push falls back to system notification when in-app is ineligible', async () => {
    const transport = new FakeTransport();
    const { notificationManager } = createSdk({ transport });
    await notificationManager.configure({
      firebaseEnabled: true,
      showSystemNotificationInForeground: true,
      inApp: { enabled: false },
    });
    const payload = makePayload({ id: 'sys_1', style: 'none' });
    transport.emitMessage(makeFcm(payload) as never);
    await flushAsync();

    expect(notificationManager.inApp.currentMessage).toBeNull();
    const displayed = eventsOf(notificationManager, NotificationManagerEventNames.notificationDisplayed);
    expect(displayed).toHaveLength(1);
    expect(displayed[0].attributes).toMatchObject({
      source: 'foreground_fallback',
      style: 'system',
    });
    await notificationManager.dispose();
  });

  test('foreground push without in-app and without fallback only records inbox', async () => {
    const transport = new FakeTransport();
    const { notificationManager, bridge } = createSdk({ transport });
    await notificationManager.configure({
      firebaseEnabled: true,
      inApp: { enabled: false },
      showSystemNotificationInForeground: false,
    });
    transport.emitMessage(makeFcm(makePayload({ id: 'quiet_1' })) as never);
    await flushAsync();
    expect(notificationManager.inbox.itemById('quiet_1')).toBeDefined();
    expect(
      bridge.calls.filter((c) => c.method === 'showLocalNotification'),
    ).toHaveLength(0);
    await notificationManager.dispose();
  });

  test('invalid, expired and malformed remote messages emit delivery errors', async () => {
    const transport = new FakeTransport();
    const clock = fakeClock('2026-01-01T12:00:00.000Z');
    const { notificationManager } = createSdk({ transport, clock: clock.now });
    await notificationManager.configure({ firebaseEnabled: true });

    // Expired payload.
    transport.emitMessage(
      makeFcm(
        makePayload({
          id: 'expired_1',
          created_at: '2026-01-01T10:00:00.000Z',
          ttl_seconds: 60,
        }),
      ) as never,
    );
    await flushAsync();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.notificationReceived)).toHaveLength(0);
    const errors = eventsOf(notificationManager, NotificationManagerEventNames.notificationDeliveryError);
    expect(
      errors.some(
        (e) =>
          e.attributes.stage === 'expiry' &&
          e.attributes.error_code === 'payload_expired',
      ),
    ).toBe(true);

    // Invalid payload (empty title).
    transport.emitMessage(
      makeFcm(makePayload({ id: 'invalid_1', title: '' })) as never,
    );
    await flushAsync();
    const parseErrors = eventsOf(
      notificationManager,
      NotificationManagerEventNames.notificationDeliveryError,
    ).filter((e) => e.attributes.stage === 'parse');
    expect(parseErrors.length).toBeGreaterThan(0);
    await notificationManager.dispose();
  });

  test('transport initialisation failure is non-fatal', async () => {
    const transport = new FakeTransport();
    transport.initializeError = new Error('firebase down');
    const { notificationManager } = createSdk({ transport });
    await notificationManager.configure({ firebaseEnabled: true });
    expect(notificationManager.pushAvailable).toBe(false);
    expect(notificationManager.deviceToken).toBeNull();
    const error = eventsOf(notificationManager, NotificationManagerEventNames.notificationDeliveryError)[0];
    expect(error.attributes.stage).toBe('firebase_init');
    // Permission falls back to the native bridge.
    const status = await notificationManager.requestPermission();
    expect(status).toBe('granted');
    expect(eventsOf(notificationManager, NotificationManagerEventNames.permissionGranted)).toHaveLength(1);
    await notificationManager.dispose();
  });

  test('token refresh updates deviceToken once', async () => {
    const transport = new FakeTransport();
    const { notificationManager } = createSdk({ transport });
    await notificationManager.configure({ firebaseEnabled: true });
    transport.emitToken('fake-token-123');
    transport.emitToken('new-token-456');
    transport.emitToken('new-token-456');
    expect(notificationManager.deviceToken).toBe('new-token-456');
    expect(eventsOf(notificationManager, NotificationManagerEventNames.tokenRefreshed)).toHaveLength(1);
    await notificationManager.dispose();
  });

  test('requestPermission / getPermissionStatus / openNotificationSettings', async () => {
    const transport = new FakeTransport();
    transport.permission = 'denied';
    const { notificationManager, bridge } = createSdk({ transport });
    await notificationManager.configure({ firebaseEnabled: true });
    const denied = await notificationManager.requestPermission();
    expect(denied).toBe('denied');
    expect(notificationManager.permissionStatus).toBe('denied');
    expect(eventsOf(notificationManager, NotificationManagerEventNames.permissionDenied)).toHaveLength(1);
    expect(notificationManager.permissionStatus).toBe('denied');
    expect(await notificationManager.openNotificationSettings()).toBe(true);
    bridge.permission = 'provisional';
    const status = await notificationManager.getPermissionStatus();
    expect(status).toBe('provisional');
    expect(notificationManager.permissionStatus).toBe('provisional');
    await notificationManager.dispose();
  });

  test('remote open (warm) dispatches navigation and emits notification_clicked', async () => {
    const transport = new FakeTransport();
    const { notificationManager } = createSdk({ transport });
    const navigated: unknown[] = [];
    const adapter: NotificationManagerNavigationAdapter = {
      name: 'test_adapter',
      isReady: () => true,
      navigate: (target) => {
        navigated.push(target);
        return true;
      },
    };
    notificationManager.addNavigationAdapter(adapter);
    await notificationManager.configure({
      firebaseEnabled: true,
      navigation: { fallbackRoute: '/home' },
    });
    const payload = makePayload({
      id: 'open_1',
      navigation: { route: '/orders/1', params: { tab: 'details' } },
    });
    transport.emitOpened(makeFcm(payload) as never);
    await flushAsync();

    const clicked = eventsOf(notificationManager, NotificationManagerEventNames.notificationClicked);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].attributes).toMatchObject({
      source: 'remote',
      cold_start: false,
    });
    expect(navigated).toEqual([
      { route: '/orders/1', params: { tab: 'details' } },
    ]);
    expect(eventsOf(notificationManager, NotificationManagerEventNames.navigationCompleted)).toHaveLength(1);
    expect(notificationManager.inbox.itemById('open_1')?.read).toBe(true);
    await notificationManager.dispose();
  });

  test('cold-start remote message is reported as notification_opened', async () => {
    const transport = new FakeTransport();
    const payload = makePayload({ id: 'cold_remote' });
    transport.initialMessage = makeFcm(payload) as never;
    const { notificationManager } = createSdk({ transport });
    await notificationManager.configure({ firebaseEnabled: true });
    const opened = eventsOf(notificationManager, NotificationManagerEventNames.notificationOpened);
    expect(opened).toHaveLength(1);
    expect(opened[0].notification_id).toBe('cold_remote');
    expect(opened[0].attributes.cold_start).toBe(true);
    expect(notificationManager.inbox.itemById('cold_remote')?.read).toBe(true);
    await notificationManager.dispose();
  });

  test('native tap, action click, dedup and dismiss cooldown via bridge events', async () => {
    const clock = fakeClock();
    const { notificationManager, bridge } = createSdk({ clock: clock.now });
    await notificationManager.configure({ firebaseEnabled: false });
    const payload = makePayload({
      id: 'tap_1',
      actions: [{ id: 'reply', title: 'Reply', destructive: false }],
    });
    // Tap from local notification.
    bridge.emitEvent({
      type: 'notification_tap',
      payload: payload as unknown as Record<string, unknown>,
      notification_id: 'tap_1',
      from_local: true,
      cold_start: false,
    });
    await flushAsync();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.notificationClicked)).toHaveLength(1);
    // Dismissal shortly after a tap is treated as part of the tap.
    bridge.emitEvent({
      type: 'notification_dismissed',
      notification_id: 'tap_1',
      from_local: true,
    });
    await flushAsync();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.notificationDismissed)).toHaveLength(0);
    // After the cooldown window a dismissal is reported.
    clock.advance(6000);
    bridge.emitEvent({
      type: 'notification_dismissed',
      notification_id: 'tap_1',
      from_local: true,
    });
    await flushAsync();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.notificationDismissed)).toHaveLength(1);

    // Duplicate tap is deduplicated.
    bridge.emitEvent({
      type: 'notification_tap',
      payload: payload as unknown as Record<string, unknown>,
      notification_id: 'tap_1',
      from_local: true,
      cold_start: false,
    });
    await flushAsync();
    expect(eventsOf(notificationManager, NotificationManagerEventNames.notificationClicked)).toHaveLength(1);

    // Action click is a distinct key.
    bridge.emitEvent({
      type: 'notification_tap',
      payload: payload as unknown as Record<string, unknown>,
      notification_id: 'tap_1',
      action_id: 'reply',
      from_local: true,
      cold_start: false,
    });
    await flushAsync();
    expect(
      eventsOf(notificationManager, NotificationManagerEventNames.notificationActionClicked),
    ).toHaveLength(1);
    await notificationManager.dispose();
  });

  test('invalid native tap payload emits delivery error', async () => {
    const { notificationManager, bridge } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false });
    bridge.emitEvent({
      type: 'notification_tap',
      payload: { id: 'x', title: '' },
      notification_id: 'x',
    });
    await flushAsync();
    const errors = eventsOf(notificationManager, NotificationManagerEventNames.notificationDeliveryError);
    expect(errors.some((e) => e.attributes.stage === 'native_event')).toBe(true);
    await notificationManager.dispose();
  });

  test('local notifications: show, dedup, validation, inbox and events', async () => {
    const { notificationManager, bridge } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false });
    const payload = makePayload({ id: 'local_1', type: 'system' });
    const result = await notificationManager.showLocalNotification(payload);
    expect(result).toEqual({
      displayed: true,
      deduped: false,
      notificationId: 'local_1',
    });
    expect(notificationManager.inbox.itemById('local_1')?.source).toBe('local');
    const displayed = eventsOf(notificationManager, NotificationManagerEventNames.notificationDisplayed);
    expect(displayed[0].attributes).toMatchObject({ source: 'local', style: 'material' });

    // Native dedup for repeat ids.
    const second = await notificationManager.showLocalNotification(payload);
    expect(second.displayed).toBe(false);
    expect(second.deduped).toBe(true);

    // Invalid payload never reaches native.
    const invalid = await notificationManager.showLocalNotification(
      makePayload({ id: 'bad_1', title: '   ' }),
    );
    expect(invalid.displayed).toBe(false);
    expect(invalid.error).toBeDefined();
    expect(
      bridge.calls.filter((c) => c.method === 'showLocalNotification'),
    ).toHaveLength(2);
    await notificationManager.dispose();
  });

  test('local notification bridge failure resolves gracefully', async () => {
    const bridge = new InMemoryNativeBridge();
    bridge.showLocalNotification = async () => {
      const error = new Error('nope') as Error & { code: string };
      error.code = 'engine_failure';
      throw error;
    };
    const { notificationManager } = createSdk({ bridge });
    await notificationManager.configure({ firebaseEnabled: false });
    const result = await notificationManager.showLocalNotification(makePayload({ id: 'fail_1' }));
    expect(result.displayed).toBe(false);
    expect(result.error).toBe('engine_failure');
    const errors = eventsOf(notificationManager, NotificationManagerEventNames.notificationDeliveryError);
    expect(errors.some((e) => e.attributes.stage === 'show_local')).toBe(true);
    await notificationManager.dispose();
  });

  test('scheduling: schedule, pending list sorted, cancel and cancel all', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { notificationManager } = createSdk({ clock: clock.now });
    await notificationManager.configure({ firebaseEnabled: false });
    const later = makePayload({ id: 'sched_b' });
    const sooner = makePayload({ id: 'sched_a' });
    expect(
      await notificationManager.scheduleLocalNotification(later, '2026-01-01T01:00:00.000Z'),
    ).toBe(true);
    expect(
      await notificationManager.scheduleLocalNotification(
        sooner,
        new Date('2026-01-01T00:10:00.000Z'),
      ),
    ).toBe(true);
    const scheduled = eventsOf(notificationManager, NotificationManagerEventNames.notificationScheduled);
    expect(scheduled).toHaveLength(2);
    expect(scheduled[0].attributes).toMatchObject({
      delay_ms: 3600000,
      type: 'order',
    });
    const pending = await notificationManager.getPendingLocalNotifications();
    expect(pending.map((p) => p.payload.id)).toEqual(['sched_a', 'sched_b']);
    expect(pending[0].scheduledAt.toISOString()).toBe(
      '2026-01-01T00:10:00.000Z',
    );

    expect(await notificationManager.cancelLocalNotification('sched_a')).toBe(true);
    expect((await notificationManager.getPendingLocalNotifications()).map((p) => p.payload.id)).toEqual([
      'sched_b',
    ]);
    expect(await notificationManager.cancelLocalNotification('')).toBe(false);
    expect(await notificationManager.cancelAllLocalNotifications()).toBe(true);
    expect(await notificationManager.getPendingLocalNotifications()).toEqual([]);
    const canceled = eventsOf(
      notificationManager,
      NotificationManagerEventNames.notificationScheduleCanceled,
    );
    expect(canceled.map((c) => c.attributes.scope)).toEqual(['single', 'all']);
    // Invalid input rejected before the bridge.
    expect(
      await notificationManager.scheduleLocalNotification(makePayload({ id: 'bad_sched', title: '' }), new Date()),
    ).toBe(false);
    await notificationManager.dispose();
  });

  test('channels and badge counts', async () => {
    const { notificationManager } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false });
    expect(
      await notificationManager.createNotificationChannel({
        id: 'orders',
        name: 'Orders',
        importance: 'high',
      }),
    ).toBe(true);
    const channels = await notificationManager.getNotificationChannels();
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({ id: 'orders', name: 'Orders', importance: 'high' });
    expect(await notificationManager.deleteNotificationChannel('orders')).toBe(true);
    expect(await notificationManager.getNotificationChannels()).toEqual([]);

    expect(await notificationManager.setBadgeCount(5)).toBe(true);
    expect(await notificationManager.getBadgeCount()).toBe(5);
    expect(await notificationManager.setBadgeCount(-3)).toBe(true);
    expect(await notificationManager.getBadgeCount()).toBe(0);
    await notificationManager.dispose();
  });

  test('audio_state native events update the audio controller', async () => {
    const { notificationManager, bridge } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false });
    const stateEvents: unknown[] = [];
    notificationManager.audio.subscribe(() => stateEvents.push(notificationManager.audio.state));
    bridge.emitEvent({
      type: 'audio_state',
      state: {
        status: 'playing',
        audio_id: 'a1',
        url: 'https://example.com/a.mp3',
        position_ms: 1000,
        duration_ms: 30000,
      },
    });
    expect(notificationManager.audio.state.status).toBe('playing');
    expect(notificationManager.audio.state.audioId).toBe('a1');
    expect(
      eventsOf(notificationManager, NotificationManagerEventNames.audioPlaybackStateChanged),
    ).toHaveLength(1);
    expect(stateEvents).toHaveLength(1);
    await notificationManager.dispose();
  });

  test('config onEvent callback receives events and errors are swallowed', async () => {
    const seen: string[] = [];
    const { notificationManager } = createSdk();
    await notificationManager.configure({
      firebaseEnabled: false,
      onEvent: (event) => {
        seen.push(event.name);
        throw new Error('consumer bug');
      },
    });
    await notificationManager.showLocalNotification(makePayload({ id: 'cb_1' }));
    expect(seen).toContain(NotificationManagerEventNames.notificationDisplayed);
    await notificationManager.dispose();
  });

  test('autoRequestPermission requests after configure', async () => {
    const { notificationManager, bridge } = createSdk();
    await notificationManager.configure({ firebaseEnabled: false, autoRequestPermission: true });
    await flushAsync();
    expect(
      bridge.calls.some((c) => c.method === 'requestPermission'),
    ).toBe(true);
    await notificationManager.dispose();
  });
});
