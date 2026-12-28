import { NotificationManagerEventNames, type NotifyInboxItem } from 'notification-manager-protocol';

import { NotificationManagerEventBus } from '../src/events';
import {
  NotificationManagerInboxManager,
  NotificationManagerKeyValueInboxStore,
  NotificationManagerMemoryInboxStore,
} from '../src/inbox';
import type {
  NotificationManagerInboxSync,
  NotificationManagerInboxSyncRequest,
  NotificationManagerInboxSyncResult,
  NotificationManagerKeyValueStorage,
} from '../src/types';
import { fakeClock, makePayload } from './helpers';

function memoryStorage(initial: Record<string, string> = {}): NotificationManagerKeyValueStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    async getItem(key) {
      return key in data ? data[key] : null;
    },
    async setItem(key, value) {
      data[key] = value;
    },
    async removeItem(key) {
      delete data[key];
    },
  };
}

function createManager(options: {
  store?: NotificationManagerMemoryInboxStore | NotificationManagerKeyValueInboxStore;
  sync?: NotificationManagerInboxSync;
  maxItems?: number;
  enabled?: boolean;
  events?: NotificationManagerEventBus;
  clock?: () => Date;
} = {}) {
  const clock = options.clock ?? fakeClock().now;
  const events = options.events ?? new NotificationManagerEventBus();
  const store = options.store ?? new NotificationManagerMemoryInboxStore();
  const manager = new NotificationManagerInboxManager({
    store,
    events,
    sync: options.sync,
    maxItems: options.maxItems ?? 50,
    storageKey: 'notification_manager_test_inbox',
    enabled: options.enabled ?? true,
    clock,
  });
  return { manager, events, store, clock };
}

describe('NotificationManagerInboxManager', () => {
  test('adds payloads, sorts newest first and emits inbox_updated', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { manager, events } = createManager({ clock: clock.now });
    const first = makePayload({ id: 'a', category: 'orders' });
    const second = makePayload({ id: 'b', category: 'promos' });
    await manager.load();
    await manager.addPayload(first);
    clock.advance(1000);
    await manager.addPayload(second, { source: 'local' });
    expect(manager.itemsList.map((i) => i.id)).toEqual(['b', 'a']);
    expect(manager.length).toBe(2);
    expect(manager.unreadCount).toBe(2);
    expect(manager.itemById('b')?.source).toBe('local');
    expect(manager.itemById('b')?.received_at).toBe('2026-01-01T00:00:01.000Z');
    expect(manager.categories.sort()).toEqual(['orders', 'promos']);
    const updated = events.recent.filter((e) => e.name === NotificationManagerEventNames.inboxUpdated);
    expect(updated).toHaveLength(2);
    expect(updated[1].attributes).toMatchObject({ action: 'added', source: 'local' });
  });

  test('updating an existing item keeps received_at, read flag and source', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { manager, events } = createManager({ clock: clock.now });
    const payload = makePayload({ id: 'dup', title: 'Original' });
    await manager.load();
    await manager.addPayload(payload, { source: 'local' });
    await manager.markRead('dup');
    clock.advance(5000);
    await manager.addPayload(makePayload({ id: 'dup', title: 'Updated' }), {
      source: 'fcm',
    });
    const item = manager.itemById('dup');
    expect(item?.payload.title).toBe('Updated');
    expect(item?.read).toBe(true);
    expect(item?.source).toBe('local');
    expect(item?.received_at).toBe('2026-01-01T00:00:00.000Z');
    const updated = events.recent.filter((e) => e.name === NotificationManagerEventNames.inboxUpdated);
    expect(updated[updated.length - 1].attributes).toMatchObject({ action: 'updated' });
  });

  test('respects maxItems by dropping the oldest entries', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { manager } = createManager({ clock: clock.now, maxItems: 2 });
    await manager.load();
    for (const id of ['a', 'b', 'c']) {
      await manager.addPayload(makePayload({ id }));
      clock.advance(1000);
    }
    expect(manager.itemsList.map((i) => i.id)).toEqual(['c', 'b']);
  });

  test('markRead, markUnread, markAllRead, remove and clear', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { manager, events } = createManager({ clock: clock.now });
    await manager.load();
    await manager.addPayload(makePayload({ id: 'a' }));
    clock.advance(1000);
    await manager.addPayload(makePayload({ id: 'b' }));
    clock.advance(1000);
    await manager.addPayload(makePayload({ id: 'c' }));

    expect(await manager.markRead('a')).toBe(true);
    expect(await manager.markRead('a')).toBe(false);
    expect(await manager.markRead('missing')).toBe(false);
    expect(manager.unreadCount).toBe(2);
    expect(manager.pendingChanges).toContainEqual({
      id: 'a',
      read: true,
      updatedAt: '2026-01-01T00:00:02.000Z',
    });
    expect(events.recent.some((e) => e.name === NotificationManagerEventNames.notificationRead)).toBe(true);

    expect(await manager.markUnread('a')).toBe(true);
    expect(manager.itemById('a')?.read).toBe(false);

    expect(await manager.markAllRead()).toBe(3);
    expect(await manager.markAllRead()).toBe(0);
    expect(manager.unreadCount).toBe(0);

    expect(await manager.remove('b')).toBe(true);
    expect(await manager.remove('b')).toBe(false);
    expect(events.recent.some((e) => e.name === NotificationManagerEventNames.notificationDeleted)).toBe(true);

    expect(await manager.clear()).toBe(2);
    expect(await manager.clear()).toBe(0);
    expect(manager.isEmpty).toBe(true);
    expect(events.recent.some((e) => e.name === NotificationManagerEventNames.inboxCleared)).toBe(true);
  });

  test('query supports category filter, unread filter and pagination', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const { manager } = createManager({ clock: clock.now });
    await manager.load();
    for (let i = 0; i < 6; i += 1) {
      clock.advance(1000);
      await manager.addPayload(
        makePayload({ id: `item_${i}`, category: i % 2 === 0 ? 'orders' : 'promos' }),
      );
    }
    await manager.markRead('item_5');
    expect(manager.query().map((i) => i.id)).toEqual([
      'item_5',
      'item_4',
      'item_3',
      'item_2',
      'item_1',
      'item_0',
    ]);
    expect(manager.query({ category: 'orders' }).map((i) => i.id)).toEqual([
      'item_4',
      'item_2',
      'item_0',
    ]);
    expect(manager.query({ unreadOnly: true }).map((i) => i.id)).not.toContain('item_5');
    const page0 = manager.query({ page: 0, pageSize: 2 });
    const page1 = manager.query({ page: 1, pageSize: 2 });
    const page2 = manager.query({ page: 2, pageSize: 2 });
    const page3 = manager.query({ page: 3, pageSize: 2 });
    expect(page0.map((i) => i.id)).toEqual(['item_5', 'item_4']);
    expect(page1.map((i) => i.id)).toEqual(['item_3', 'item_2']);
    expect(page2.map((i) => i.id)).toEqual(['item_1', 'item_0']);
    expect(page3).toEqual([]);
    expect(manager.pageCount({ pageSize: 2 })).toBe(3);
    expect(manager.pageCount({ category: 'orders', pageSize: 2 })).toBe(2);
    expect(manager.query({ page: -1 })).toEqual([]);
    expect(manager.pageCount({ pageSize: 0 })).toBe(0);
  });

  test('disabled inbox ignores writes and loads nothing', async () => {
    const { manager } = createManager({ enabled: false });
    await manager.load();
    expect(await manager.addPayload(makePayload({ id: 'x' }))).toBeNull();
    expect(manager.length).toBe(0);
    expect(manager.query()).toEqual([]);
  });

  test('persists through a key/value store and reloads', async () => {
    const storage = memoryStorage();
    const store = new NotificationManagerKeyValueInboxStore('notification_manager_inbox_v1', storage);
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const first = createManager({ store, clock: clock.now });
    await first.manager.load();
    await first.manager.addPayload(makePayload({ id: 'p1' }), { source: 'local' });
    await first.manager.markRead('p1');
    expect(typeof storage.data.notification_manager_inbox_v1).toBe('string');

    const second = createManager({ store, clock: clock.now });
    await second.manager.load();
    expect(second.manager.itemById('p1')?.read).toBe(true);
    expect(second.manager.itemById('p1')?.source).toBe('local');
  });

  test('corrupt persisted entries are skipped and persist errors are reported', async () => {
    const storage = memoryStorage({
      notification_manager_inbox_v1: JSON.stringify([
        { garbage: true },
        'not json',
        {
          id: 'ok_1',
          payload: makePayload({ id: 'ok_1' }),
          received_at: '2026-01-01T00:00:00.000Z',
          read: false,
          source: 'fcm',
        },
      ]),
    });
    const store = new NotificationManagerKeyValueInboxStore('notification_manager_inbox_v1', storage);
    const { manager } = createManager({ store });
    await manager.load();
    expect(manager.itemsList.map((i) => i.id)).toEqual(['ok_1']);

    const failingStore = new NotificationManagerMemoryInboxStore();
    failingStore.save = async () => {
      throw new Error('disk full');
    };
    const events = new NotificationManagerEventBus();
    const failing = createManager({ store: failingStore, events });
    await failing.manager.load();
    await failing.manager.addPayload(makePayload({ id: 'f1' }));
    expect(failing.manager.lastError).toContain('persist_failed');
    expect(
      events.recent.some(
        (e) =>
          e.name === NotificationManagerEventNames.notificationDeliveryError &&
          e.attributes.stage === 'inbox_persist',
      ),
    ).toBe(true);
  });

  test('syncNow merges remote changes and items, then clears pending changes', async () => {
    const clock = fakeClock('2026-01-01T00:00:00.000Z');
    const requests: NotificationManagerInboxSyncRequest[] = [];
    const sync: NotificationManagerInboxSync = {
      async sync(request): Promise<NotificationManagerInboxSyncResult> {
        requests.push(request);
        return {
          items: [
            {
              id: 'remote_1',
              payload: makePayload({ id: 'remote_1', title: 'From server' }),
              received_at: '2026-01-01T00:00:05.000Z',
              read: false,
              source: 'fcm',
            },
            {
              id: 'a',
              payload: makePayload({ id: 'a', title: 'Server copy' }),
              received_at: '2025-12-31T00:00:00.000Z',
              read: false,
              source: 'fcm',
            },
          ],
          changes: [
            { id: 'remote_1', read: true, updatedAt: '2026-01-01T00:00:06.000Z' },
            { id: 'gone', deleted: true, updatedAt: '2026-01-01T00:00:06.000Z' },
          ],
          syncedAt: '2026-01-01T00:01:00.000Z',
        };
      },
    };
    const { manager, events } = createManager({ clock: clock.now, sync });
    await manager.load();
    await manager.addPayload(makePayload({ id: 'a' }));
    await manager.addPayload(makePayload({ id: 'gone' }));
    await manager.markRead('a');

    const result = await manager.syncNow();
    expect(result?.syncedAt).toBe('2026-01-01T00:01:00.000Z');
    expect(requests).toHaveLength(1);
    expect(requests[0].changes.map((c) => c.id)).toContain('a');
    expect(requests[0].items.map((i) => i.id).sort()).toEqual(['a', 'gone']);
    // Server deletion applied.
    expect(manager.itemById('gone')).toBeUndefined();
    // Remote read change applied.
    expect(manager.itemById('remote_1')?.read).toBe(true);
    // Local read state wins; local newer payload retained.
    expect(manager.itemById('a')?.read).toBe(true);
    expect(manager.itemById('a')?.payload.title).toBe('Order shipped');
    expect(manager.pendingChanges).toEqual([]);
    expect(manager.lastSyncedAt).toBe('2026-01-01T00:01:00.000Z');
    expect(manager.lastError).toBeNull();
    expect(events.recent.some((e) => e.name === NotificationManagerEventNames.inboxSynced)).toBe(true);

    // Second sync sends `since`.
    await manager.syncNow();
    expect(requests[1].since).toBe('2026-01-01T00:01:00.000Z');
  });

  test('sync failures are captured and emit inbox_sync_failed', async () => {
    const sync: NotificationManagerInboxSync = {
      async sync() {
        throw new Error('offline');
      },
    };
    const { manager, events } = createManager({ sync });
    await manager.load();
    const result = await manager.syncNow();
    expect(result).toBeNull();
    expect(manager.lastError).toContain('offline');
    expect(manager.isSyncing).toBe(false);
    expect(events.recent.some((e) => e.name === NotificationManagerEventNames.inboxSyncFailed)).toBe(true);
  });

  test('syncNow is a no-op without a backend and notifies subscribers', async () => {
    const { manager } = createManager();
    await manager.load();
    expect(await manager.syncNow()).toBeNull();
    let notified = 0;
    const unsubscribe = manager.subscribe(() => {
      notified += 1;
    });
    await manager.addPayload(makePayload({ id: 'sub_1' }));
    expect(notified).toBeGreaterThan(0);
    expect(manager.getVersion()).toBeGreaterThan(1);
    unsubscribe();
    const before = notified;
    await manager.addPayload(makePayload({ id: 'sub_2' }));
    expect(notified).toBe(before);
  });

  test('memory store sanitises duplicate ids on load', async () => {
    const initial: NotifyInboxItem[] = [
      {
        id: 'x',
        payload: makePayload({ id: 'x' }),
        received_at: '2026-01-01T00:00:00.000Z',
        read: false,
        source: 'fcm',
      },
      {
        id: 'x',
        payload: makePayload({ id: 'x' }),
        received_at: '2026-01-01T00:00:01.000Z',
        read: true,
        source: 'fcm',
      },
    ];
    const { manager } = createManager({
      store: new NotificationManagerMemoryInboxStore(initial),
    });
    await manager.load();
    expect(manager.length).toBe(1);
  });
});
