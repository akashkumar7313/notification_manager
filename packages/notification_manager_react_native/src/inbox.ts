import { makeInboxItem, NotificationManagerEventNames } from 'notification-manager-protocol';
import type { NotifyInboxItem, NotifyPayload } from 'notification-manager-protocol';

import type { NotificationManagerEventBus } from './events';
import type {
  NotificationManagerInboxSourceValue,
  NotificationManagerInboxStateChange,
  NotificationManagerInboxSync,
  NotificationManagerInboxSyncRequest,
  NotificationManagerInboxSyncResult,
  NotificationManagerKeyValueStorage,
} from './types';

export interface NotificationManagerInboxStore {
  load(): Promise<NotifyInboxItem[]>;
  save(items: NotifyInboxItem[]): Promise<void>;
  clear(): Promise<void>;
}

/** In-memory store. Useful for tests and for apps that manage persistence themselves. */
export class NotificationManagerMemoryInboxStore implements NotificationManagerInboxStore {
  private items: string[] = [];

  constructor(initial: NotifyInboxItem[] = []) {
    this.items = initial.map((item) => JSON.stringify(item));
  }

  async load(): Promise<NotifyInboxItem[]> {
    const result: NotifyInboxItem[] = [];
    for (const raw of this.items) {
      try {
        const parsed = JSON.parse(raw) as NotifyInboxItem;
        if (parsed && typeof parsed.id === 'string' && parsed.payload) {
          result.push(parsed);
        }
      } catch {
        // Skip corrupt entries.
      }
    }
    return result;
  }

  async save(items: NotifyInboxItem[]): Promise<void> {
    this.items = items.map((item) => JSON.stringify(item));
  }

  async clear(): Promise<void> {
    this.items = [];
  }
}

/**
 * Key/value backed store. Pass an object implementing NotificationManagerKeyValueStorage
 * (for example an AsyncStorage wrapper) or use NotificationManagerAsyncStorageInboxStore.
 */
export class NotificationManagerKeyValueInboxStore implements NotificationManagerInboxStore {
  constructor(
    private readonly storageKey: string,
    private readonly storage: NotificationManagerKeyValueStorage,
  ) {}

  async load(): Promise<NotifyInboxItem[]> {
    const raw = await this.storage.getItem(this.storageKey);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      const items: NotifyInboxItem[] = [];
      for (const entry of parsed) {
        try {
          const item =
            typeof entry === 'string'
              ? (JSON.parse(entry) as NotifyInboxItem)
              : (entry as NotifyInboxItem);
          if (item && typeof item.id === 'string' && item.payload) {
            items.push(item);
          }
        } catch {
          // Skip corrupt entries.
        }
      }
      return items;
    } catch {
      return [];
    }
  }

  async save(items: NotifyInboxItem[]): Promise<void> {
    await this.storage.setItem(this.storageKey, JSON.stringify(items));
  }

  async clear(): Promise<void> {
    await this.storage.removeItem(this.storageKey);
  }
}

type AsyncStorageLike = NotificationManagerKeyValueStorage;

function loadAsyncStorage(): AsyncStorageLike | null {
  try {
    // Optional peer dependency: resolved lazily so apps without it still work.
    const mod = require('@react-native-async-storage/async-storage');
    return (mod?.default ?? mod) as AsyncStorageLike;
  } catch {
    return null;
  }
}

/** Inbox store persisted with @react-native-async-storage/async-storage. */
export class NotificationManagerAsyncStorageInboxStore extends NotificationManagerKeyValueInboxStore {
  constructor(storageKey = 'notification_manager_inbox_v1', storage?: NotificationManagerKeyValueStorage) {
    const resolved = storage ?? loadAsyncStorage();
    if (!resolved) {
      throw new Error(
        '@react-native-async-storage/async-storage is not installed. Install it or pass a custom store.',
      );
    }
    super(storageKey, resolved);
  }
}

export async function createDefaultInboxStore(
  storageKey: string,
): Promise<NotificationManagerInboxStore> {
  const storage = loadAsyncStorage();
  if (storage) {
    return new NotificationManagerKeyValueInboxStore(storageKey, storage);
  }
  return new NotificationManagerMemoryInboxStore();
}

export class NotificationManagerInboxManager {
  private items: NotifyInboxItem[] = [];
  private loaded = false;
  private loading: Promise<void> | null = null;
  private syncing = false;
  private syncedAtValue: string | null = null;
  private errorValue: string | null = null;
  private changesLog: NotificationManagerInboxStateChange[] = [];
  private readonly changeListeners = new Set<() => void>();
  private snapshotVersion = 0;

  constructor(
    private readonly options: {
      store: NotificationManagerInboxStore;
      events: NotificationManagerEventBus;
      sync?: NotificationManagerInboxSync;
      maxItems: number;
      storageKey: string;
      enabled: boolean;
      clock: () => Date;
    },
  ) {}

  get isEnabled(): boolean {
    return this.options.enabled;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  get isSyncing(): boolean {
    return this.syncing;
  }

  get lastSyncedAt(): string | null {
    return this.syncedAtValue;
  }

  get lastError(): string | null {
    return this.errorValue;
  }

  get pendingChanges(): NotificationManagerInboxStateChange[] {
    return [...this.changesLog];
  }

  /** Inbox items, newest first. */
  get itemsList(): NotifyInboxItem[] {
    return [...this.items];
  }

  get length(): number {
    return this.items.length;
  }

  get isEmpty(): boolean {
    return this.items.length === 0;
  }

  get unreadCount(): number {
    return this.items.filter((item) => !item.read).length;
  }

  get categories(): string[] {
    const set = new Set<string>();
    for (const item of this.items) set.add(item.payload.category);
    return [...set];
  }

  getVersion(): number {
    return this.snapshotVersion;
  }

  subscribe(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private notify(): void {
    this.snapshotVersion += 1;
    for (const listener of [...this.changeListeners]) {
      try {
        listener();
      } catch {
        // Ignore consumer errors.
      }
    }
  }

  itemById(id: string): NotifyInboxItem | undefined {
    return this.items.find((item) => item.id === id);
  }

  async load(): Promise<void> {
    if (!this.options.enabled || this.loaded) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const stored = await this.options.store.load();
        this.items = this.sanitize(stored);
        this.sort();
        this.trim();
      } catch (error) {
        this.errorValue = `load_failed: ${String(error)}`;
        this.items = [];
      } finally {
        this.loaded = true;
        this.loading = null;
        this.notify();
      }
    })();
    return this.loading;
  }

  private sanitize(items: NotifyInboxItem[]): NotifyInboxItem[] {
    const seen = new Set<string>();
    const result: NotifyInboxItem[] = [];
    for (const item of items) {
      if (!item || typeof item.id !== 'string' || !item.payload || seen.has(item.id)) {
        continue;
      }
      seen.add(item.id);
      result.push(item);
    }
    return result;
  }

  private sort(): void {
    this.items.sort((a, b) => {
      const byTime = b.received_at.localeCompare(a.received_at);
      if (byTime !== 0) return byTime;
      return b.id.localeCompare(a.id);
    });
  }

  private trim(): void {
    while (this.items.length > this.options.maxItems) {
      this.items.pop();
    }
  }

  private async persist(): Promise<void> {
    try {
      await this.options.store.save(this.items);
    } catch (error) {
      this.errorValue = `persist_failed: ${String(error)}`;
      this.options.events.emitNamed(NotificationManagerEventNames.notificationDeliveryError, {
        attributes: { stage: 'inbox_persist', code: 'persist_failed' },
      });
    }
  }

  /**
   * Inserts a payload or updates the existing entry with the same id. Updates
   * keep the original receivedAt, read flag and source so repeated delivery
   * never resurfaces an already-read item as unread or moves it to the top.
   */
  async addPayload(
    payload: NotifyPayload,
    options: {
      source?: NotificationManagerInboxSourceValue;
      receivedAt?: Date;
      emitEvent?: boolean;
    } = {},
  ): Promise<NotifyInboxItem | null> {
    if (!this.options.enabled) return null;
    const source = options.source ?? 'fcm';
    const existingIndex = this.items.findIndex((item) => item.id === payload.id);
    let stored: NotifyInboxItem;
    let updated: boolean;
    if (existingIndex >= 0) {
      const existing = this.items[existingIndex];
      stored = {
        ...existing,
        payload,
      };
      this.items[existingIndex] = stored;
      updated = true;
    } else {
      stored = makeInboxItem({
        payload,
        receivedAt: options.receivedAt ?? this.options.clock(),
        source,
      });
      this.items.push(stored);
      this.sort();
      this.trim();
      updated = false;
    }
    await this.persist();
    this.notify();
    if (options.emitEvent !== false) {
      this.options.events.emitNamed(NotificationManagerEventNames.inboxUpdated, {
        notificationId: payload.id,
        attributes: {
          action: updated ? 'updated' : 'added',
          source,
          unread: this.unreadCount,
          total: this.items.length,
        },
      });
    }
    return stored;
  }

  async markRead(id: string, emitEvent = true): Promise<boolean> {
    const index = this.items.findIndex((item) => item.id === id);
    if (index < 0) return false;
    const item = this.items[index];
    if (item.read) return false;
    this.items[index] = { ...item, read: true };
    this.changesLog.push({
      id,
      read: true,
      updatedAt: this.options.clock().toISOString(),
    });
    await this.persist();
    this.notify();
    if (emitEvent) {
      this.options.events.emitNamed(NotificationManagerEventNames.notificationRead, {
        notificationId: id,
        attributes: { unread: this.unreadCount },
      });
    }
    return true;
  }

  async markUnread(id: string): Promise<boolean> {
    const index = this.items.findIndex((item) => item.id === id);
    if (index < 0) return false;
    const item = this.items[index];
    if (!item.read) return false;
    this.items[index] = { ...item, read: false };
    await this.persist();
    this.notify();
    return true;
  }

  async markAllRead(): Promise<number> {
    let changed = 0;
    const now = this.options.clock().toISOString();
    this.items = this.items.map((item) => {
      if (item.read) return item;
      changed += 1;
      this.changesLog.push({ id: item.id, read: true, updatedAt: now });
      return { ...item, read: true };
    });
    if (changed === 0) return 0;
    await this.persist();
    this.notify();
    this.options.events.emitNamed(NotificationManagerEventNames.inboxUpdated, {
      attributes: { action: 'mark_all_read', unread: 0, total: this.items.length },
    });
    return changed;
  }

  async remove(id: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length === before) return false;
    this.changesLog.push({
      id,
      deleted: true,
      updatedAt: this.options.clock().toISOString(),
    });
    await this.persist();
    this.notify();
    this.options.events.emitNamed(NotificationManagerEventNames.notificationDeleted, {
      notificationId: id,
      attributes: { unread: this.unreadCount, total: this.items.length },
    });
    return true;
  }

  async clear(): Promise<number> {
    const removed = this.items.length;
    if (removed === 0) return 0;
    const now = this.options.clock().toISOString();
    for (const item of this.items) {
      this.changesLog.push({ id: item.id, deleted: true, updatedAt: now });
    }
    this.items = [];
    try {
      await this.options.store.clear();
    } catch (error) {
      this.errorValue = `clear_failed: ${String(error)}`;
    }
    this.notify();
    this.options.events.emitNamed(NotificationManagerEventNames.inboxCleared, {
      attributes: { removed },
    });
    return removed;
  }

  query(options: {
    category?: string;
    unreadOnly?: boolean;
    page?: number;
    pageSize?: number;
  } = {}): NotifyInboxItem[] {
    const page = options.page ?? 0;
    const pageSize = options.pageSize ?? 20;
    if (!this.options.enabled || page < 0 || pageSize <= 0) return [];
    const filtered = this.items.filter((item) => {
      if (options.category !== undefined && item.payload.category !== options.category) {
        return false;
      }
      if (options.unreadOnly === true && item.read) return false;
      return true;
    });
    const start = page * pageSize;
    if (start >= filtered.length) return [];
    return filtered.slice(start, start + pageSize);
  }

  pageCount(options: {
    category?: string;
    unreadOnly?: boolean;
    pageSize?: number;
  } = {}): number {
    const pageSize = options.pageSize ?? 20;
    if (!this.options.enabled || pageSize <= 0) return 0;
    const count = this.items.filter((item) => {
      if (options.category !== undefined && item.payload.category !== options.category) {
        return false;
      }
      if (options.unreadOnly === true && item.read) return false;
      return true;
    }).length;
    return Math.ceil(count / pageSize);
  }

  /**
   * Runs the configured two-way sync. Server deletions and read flags are
   * applied first, then remote items are merged (local read state wins over
   * remote unread; newer received_at wins for payload content). Never throws.
   */
  async syncNow(): Promise<NotificationManagerInboxSyncResult | null> {
    const backend = this.options.sync;
    if (!this.options.enabled || !backend || this.syncing) return null;
    this.syncing = true;
    this.notify();
    try {
      const request: NotificationManagerInboxSyncRequest = {
        items: [...this.items],
        changes: [...this.changesLog],
      };
      if (this.syncedAtValue) request.since = this.syncedAtValue;
      const result = await backend.sync(request);
      const readByServer = new Set<string>();
      const deletedByServer = new Set<string>();
      for (const change of result.changes ?? []) {
        if (!change || !change.id) continue;
        if (change.deleted) {
          deletedByServer.add(change.id);
          this.items = this.items.filter((item) => item.id !== change.id);
        } else if (change.read) {
          readByServer.add(change.id);
        }
      }
      this.items = this.items.map((item) =>
        readByServer.has(item.id) && !item.read ? { ...item, read: true } : item,
      );
      for (const remote of result.items ?? []) {
        if (!remote || typeof remote.id !== 'string' || !remote.payload) continue;
        if (deletedByServer.has(remote.id)) continue;
        const index = this.items.findIndex((item) => item.id === remote.id);
        if (index >= 0) {
          const local = this.items[index];
          const useRemote =
            Date.parse(remote.received_at) > Date.parse(local.received_at);
          this.items[index] = {
            payload: useRemote ? remote.payload : local.payload,
            received_at: useRemote ? remote.received_at : local.received_at,
            read: local.read || remote.read || readByServer.has(remote.id),
            source: useRemote ? remote.source : local.source,
            id: local.id,
          };
        } else {
          this.items.push({
            id: remote.id,
            payload: remote.payload,
            received_at: remote.received_at,
            read: remote.read || readByServer.has(remote.id),
            source: remote.source,
          });
        }
      }
      this.sort();
      this.trim();
      this.changesLog = [];
      this.syncedAtValue = (result.syncedAt ?? this.options.clock().toISOString());
      this.errorValue = null;
      await this.persist();
      this.notify();
      this.options.events.emitNamed(NotificationManagerEventNames.inboxSynced, {
        attributes: {
          received: (result.items ?? []).length,
          applied_changes: (result.changes ?? []).length,
          unread: this.unreadCount,
          total: this.items.length,
        },
      });
      return result;
    } catch (error) {
      this.errorValue = `sync_failed: ${String(error)}`;
      this.notify();
      this.options.events.emitNamed(NotificationManagerEventNames.inboxSyncFailed, {
        attributes: { error_type: error instanceof Error ? error.name : typeof error },
      });
      return null;
    } finally {
      this.syncing = false;
      this.notify();
    }
  }

  /** Drops all in-memory state (used by dispose). */
  dispose(): void {
    this.changeListeners.clear();
  }
}
