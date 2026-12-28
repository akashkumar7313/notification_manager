import { NotificationManagerEventNames, type NotifyNavigation } from 'notification-manager-protocol';

import { NotificationManagerEventBus } from '../src/events';
import {
  NotificationManagerNavigationManager,
  NotificationManagerReactNavigationAdapter,
  parseNotificationManagerDeepLink,
  type NotificationManagerNavigationAdapter,
  type NotificationManagerReactNavigationRef,
} from '../src/navigation';
import { flushAsync } from './helpers';

function setup(config: { fallbackRoute?: string; fallbackParams?: Record<string, string>; maxPending?: number } = {}) {
  const events = new NotificationManagerEventBus();
  let now = 0;
  const manager = new NotificationManagerNavigationManager({
    config,
    events,
    clock: () => now,
  });
  return {
    manager,
    events,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function names(events: NotificationManagerEventBus): string[] {
  return events.recent.map((e) => e.name);
}

describe('NotificationManagerNavigationManager', () => {
  test('dispatches to the first handling adapter and emits navigation_completed', async () => {
    const { manager, events, advance } = setup();
    const calls: Array<{ adapter: string; target: NotifyNavigation }> = [];
    const first: NotificationManagerNavigationAdapter = {
      name: 'first',
      isReady: async () => true,
      navigate: async (target) => {
        calls.push({ adapter: 'first', target });
        return false;
      },
    };
    const second: NotificationManagerNavigationAdapter = {
      name: 'second',
      isReady: () => true,
      navigate: async (target) => {
        calls.push({ adapter: 'second', target });
        return true;
      },
    };
    manager.addAdapter(first);
    manager.addAdapter(second);
    await manager.dispatch(
      { route: '/orders/1', params: { tab: 'items' } },
      { notificationId: 'n1', actionId: 'view' },
    );
    expect(calls.map((c) => c.adapter)).toEqual(['first', 'second']);
    expect(calls[1].target).toEqual({ route: '/orders/1', params: { tab: 'items' } });
    const completed = events.recent.find((e) => e.name === NotificationManagerEventNames.navigationCompleted);
    expect(completed?.notification_id).toBe('n1');
    expect(completed?.attributes).toMatchObject({
      adapter: 'second',
      fallback: false,
      action_id: 'view',
      target_type: 'route',
      route: '/orders/1',
    });
    advance(50);
    await manager.dispatch({ route: '/x', params: {} }, { notificationId: 'n2' });
    const secondCompleted = events.recent.filter(
      (e) => e.name === NotificationManagerEventNames.navigationCompleted,
    )[1];
    expect(secondCompleted.attributes.queued_ms).toBe(0);
    manager.dispose();
  });

  test('empty target fails without calling adapters', async () => {
    const { manager, events } = setup();
    const navigate = jest.fn(() => true);
    manager.addAdapter({ name: 'a', isReady: () => true, navigate });
    await manager.dispatch({ params: {} }, { notificationId: 'empty' });
    expect(navigate).not.toHaveBeenCalled();
    const failed = events.recent.find((e) => e.name === NotificationManagerEventNames.navigationFailed);
    expect(failed?.attributes).toMatchObject({ reason: 'empty_target', target_type: 'empty' });
  });

  test('queues targets while adapters are not ready and flushes on readiness', async () => {
    const { manager, events, advance } = setup();
    const navigated: NotifyNavigation[] = [];
    let ready = false;
    let notifyReady: ((ready: boolean) => void) | null = null;
    const adapter: NotificationManagerNavigationAdapter = {
      name: 'lazy',
      isReady: () => ready,
      onReadinessChanged: (listener) => {
        notifyReady = listener;
        return () => {
          notifyReady = null;
        };
      },
      navigate: (target) => {
        navigated.push(target);
        return true;
      },
    };
    manager.addAdapter(adapter);
    await manager.dispatch({ route: '/a', params: {} }, { notificationId: 'q1' });
    await manager.dispatch({ route: '/b', params: {} }, { notificationId: 'q2' });
    expect(navigated).toEqual([]);
    expect(manager.pendingCount).toBe(2);
    const queued = events.recent.filter((e) => e.name === NotificationManagerEventNames.navigationQueued);
    expect(queued).toHaveLength(2);
    expect(queued[0].attributes).toMatchObject({ waiting: 1, route: '/a' });
    // Advance while queued so queued_ms is measured from enqueue time.
    advance(120);
    ready = true;
    notifyReady!(true);
    await flushAsync();
    expect(navigated.map((t) => t.route)).toEqual(['/a', '/b']);
    expect(manager.pendingCount).toBe(0);
    const completed = events.recent.filter(
      (e) => e.name === NotificationManagerEventNames.navigationCompleted,
    );
    expect(completed).toHaveLength(2);
    expect(completed[0].attributes.queued_ms).toBe(120);
    manager.dispose();
  });

  test('readiness notification drains queue automatically', async () => {
    const { manager } = setup();
    let ready = false;
    let notify: ((ready: boolean) => void) | null = null;
    const navigated: string[] = [];
    manager.addAdapter({
      name: 'lazy',
      isReady: () => ready,
      onReadinessChanged: (listener) => {
        notify = listener;
        return () => {};
      },
      navigate: (target) => {
        navigated.push(target.route ?? '');
        return true;
      },
    });
    await manager.dispatch({ route: '/one', params: {} });
    expect(manager.pendingCount).toBe(1);
    ready = true;
    notify!(true);
    await flushAsync();
    expect(navigated).toEqual(['/one']);
    expect(manager.pendingCount).toBe(0);
    manager.dispose();
  });

  test('uses fallback route when no adapter handles the target', async () => {
    const { manager, events } = setup({
      fallbackRoute: '/home',
      fallbackParams: { from: 'notification' },
    });
    const navigated: NotifyNavigation[] = [];
    manager.addAdapter({
      name: 'router',
      isReady: () => true,
      navigate: (target) => {
        navigated.push(target);
        return target.route === '/home';
      },
    });
    await manager.dispatch({ route: '/missing', params: { id: '7' } }, { notificationId: 'nf' });
    expect(navigated).toEqual([
      { route: '/missing', params: { id: '7' } },
      { route: '/home', params: { from: 'notification', id: '7' } },
    ]);
    const completed = events.recent.find((e) => e.name === NotificationManagerEventNames.navigationCompleted);
    expect(completed?.attributes).toMatchObject({
      adapter: 'router',
      fallback: true,
      route: '/missing',
    });
  });

  test('fails with not_handled / no_adapter / error and never throws on adapter exceptions', async () => {
    const { manager, events } = setup();
    await manager.dispatch({ route: '/a', params: {} });
    expect(
      events.recent.find((e) => e.name === NotificationManagerEventNames.navigationFailed)?.attributes.reason,
    ).toBe('no_adapter');

    const failing: NotificationManagerNavigationAdapter = {
      name: 'failing',
      isReady: () => true,
      navigate: () => {
        throw new RangeError('bad route');
      },
    };
    manager.addAdapter(failing);
    await manager.dispatch({ route: '/b', params: {} });
    const failed = events.recent
      .filter((e) => e.name === NotificationManagerEventNames.navigationFailed)
      .pop();
    expect(failed?.attributes).toMatchObject({ reason: 'error', error_type: 'RangeError' });

    manager.removeAdapter(failing);
    manager.addAdapter({ name: 'noop', isReady: () => true, navigate: () => false });
    await manager.dispatch({ route: '/c', params: {} });
    const last = events.recent
      .filter((e) => e.name === NotificationManagerEventNames.navigationFailed)
      .pop();
    expect(last?.attributes.reason).toBe('not_handled');
    manager.dispose();
  });

  test('drops the oldest queued targets beyond maxPending', async () => {
    const { manager } = setup({ maxPending: 2 });
    const navigated: string[] = [];
    manager.addAdapter({
      name: 'lazy',
      isReady: () => false,
      navigate: (target) => {
        navigated.push(target.route ?? '');
        return true;
      },
    });
    await manager.dispatch({ route: '/1', params: {} });
    await manager.dispatch({ route: '/2', params: {} });
    await manager.dispatch({ route: '/3', params: {} });
    expect(manager.pendingCount).toBe(2);
    manager.dispose();
    // Disposed manager ignores dispatches and never throws.
    await manager.dispatch({ route: '/4', params: {} });
    expect(manager.pendingCount).toBe(0);
  });

  test('adapter readiness errors are treated as not ready', async () => {
    const { manager, events } = setup();
    manager.addAdapter({
      name: 'broken',
      isReady: () => {
        throw new Error('not mounted');
      },
      navigate: () => true,
    });
    await manager.dispatch({ route: '/a', params: {} });
    expect(manager.pendingCount).toBe(1);
    expect(names(events)).toContain(NotificationManagerEventNames.navigationQueued);
    manager.dispose();
  });
});

describe('parseNotificationManagerDeepLink', () => {
  test('parses https links with query parameters', () => {
    const parsed = parseNotificationManagerDeepLink('https://shop.example.com/orders/42?tab=items&ref=a+b');
    expect(parsed).toEqual({
      scheme: 'https',
      host: 'shop.example.com',
      path: '/orders/42',
      query: { tab: 'items', ref: 'a b' },
    });
  });

  test('parses custom scheme links, preserving the host', () => {
    const parsed = parseNotificationManagerDeepLink('myapp://orders/42?id=7');
    expect(parsed).toEqual({
      scheme: 'myapp',
      host: 'orders',
      path: '/42',
      query: { id: '7' },
    });
  });

  test('rejects links without a scheme and tolerates malformed escapes', () => {
    expect(parseNotificationManagerDeepLink('not a link')).toBeNull();
    expect(parseNotificationManagerDeepLink('/orders/1')).toBeNull();
    const parsed = parseNotificationManagerDeepLink('https://example.com/a?x=%E0%A4%A');
    expect(parsed?.query.x).toBe('%E0%A4%A');
    expect(parseNotificationManagerDeepLink('https://example.com/a?flag')).toEqual({
      scheme: 'https',
      host: 'example.com',
      path: '/a',
      query: { flag: '' },
    });
  });
});

describe('NotificationManagerReactNavigationAdapter', () => {
  function ref(ready: boolean): NotificationManagerReactNavigationRef & {
    calls: Array<{ name: string; params?: Record<string, string> }>;
  } {
    const calls: Array<{ name: string; params?: Record<string, string> }> = [];
    return {
      calls,
      isReady: () => ready,
      navigate(name, params) {
        calls.push({ name, params });
      },
    };
  }

  test('is not ready until the navigation ref reports ready', async () => {
    const navigationRef = ref(false);
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef);
    expect(adapter.isReady()).toBe(false);
    expect(await adapter.navigate({ route: '/a', params: {} })).toBe(false);
    let becameReady = false;
    const unsubscribe = adapter.onReadinessChanged((ready) => {
      becameReady = ready;
    });
    adapter.markReady();
    expect(becameReady).toBe(true);
    expect(adapter.isReady()).toBe(true);
    expect(await adapter.navigate({ route: '/a', params: { x: '1' } })).toBe(true);
    expect(navigationRef.calls).toEqual([{ name: 'a', params: { x: '1' } }]);
    unsubscribe();
  });

  test('maps route targets by stripping leading slashes', async () => {
    const navigationRef = ref(true);
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef);
    await adapter.navigate({ route: 'OrderDetail', params: { id: '5' } });
    expect(navigationRef.calls[0]).toEqual({ name: 'OrderDetail', params: { id: '5' } });
    await adapter.navigate({ route: '///OrderDetail', params: {} });
    expect(navigationRef.calls[1]).toEqual({ name: 'OrderDetail', params: undefined });
  });

  test('maps https and custom-scheme deep links with query parameters', async () => {
    const navigationRef = ref(true);
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef);
    await adapter.navigate({
      deep_link: 'https://example.com/orders/42?tab=items&x=override',
      params: { x: 'payload', y: '2' },
    });
    expect(navigationRef.calls[0]).toEqual({
      name: 'orders/42',
      params: { tab: 'items', x: 'payload', y: '2' },
    });
    await adapter.navigate({
      deep_link: 'myapp://orders/42?id=7',
      params: {},
    });
    expect(navigationRef.calls[1]).toEqual({
      name: 'orders/42',
      params: { id: '7' },
    });
    await adapter.navigate({ deep_link: 'myapp:///chat', params: {} });
    expect(navigationRef.calls[2]).toEqual({ name: 'chat', params: undefined });
  });

  test('uses a custom deep-link resolver and rejects unresolved links', async () => {
    const navigationRef = ref(true);
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef, {
      name: 'custom_nav',
      deepLinkResolver: (url) =>
        url.path === '/orders/42'
          ? { name: 'OrderDetail', params: { id: '42' } }
          : null,
    });
    expect(adapter.name).toBe('custom_nav');
    expect(
      await adapter.navigate({ deep_link: 'https://example.com/orders/42', params: { ref: 'push' } }),
    ).toBe(true);
    expect(navigationRef.calls[0]).toEqual({
      name: 'OrderDetail',
      params: { id: '42', ref: 'push' },
    });
    expect(
      await adapter.navigate({ deep_link: 'https://example.com/other', params: {} }),
    ).toBe(false);
    expect(navigationRef.calls).toHaveLength(1);
  });

  test('navigation exceptions are swallowed and reported as unhandled', async () => {
    const navigationRef: NotificationManagerReactNavigationRef = {
      isReady: () => true,
      navigate: () => {
        throw new Error('navigator not mounted');
      },
    };
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef);
    expect(await adapter.navigate({ route: '/a', params: {} })).toBe(false);
  });

  test('works end to end with the navigation manager', async () => {
    const { manager, events } = setup({ fallbackRoute: '/home' });
    const navigationRef = ref(false);
    const adapter = new NotificationManagerReactNavigationAdapter(navigationRef);
    manager.addAdapter(adapter);
    await manager.dispatch({ route: '/orders/1', params: {} }, { notificationId: 'n1' });
    expect(manager.pendingCount).toBe(1);
    adapter.markReady();
    await flushAsync();
    expect(navigationRef.calls).toEqual([{ name: 'orders/1', params: undefined }]);
    const completed = events.recent.find((e) => e.name === NotificationManagerEventNames.navigationCompleted);
    expect(completed?.attributes).toMatchObject({ adapter: 'react_navigation', fallback: false });
    manager.dispose();
  });
});
