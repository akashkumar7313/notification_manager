import type { NotifyInboxItem, NotifyPayload } from 'notification-manager-protocol';
import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerInboxSourceValue, NotificationManagerInboxStateChange, NotificationManagerInboxSync, NotificationManagerInboxSyncResult, NotificationManagerKeyValueStorage } from './types';
export interface NotificationManagerInboxStore {
    load(): Promise<NotifyInboxItem[]>;
    save(items: NotifyInboxItem[]): Promise<void>;
    clear(): Promise<void>;
}
/** In-memory store. Useful for tests and for apps that manage persistence themselves. */
export declare class NotificationManagerMemoryInboxStore implements NotificationManagerInboxStore {
    private items;
    constructor(initial?: NotifyInboxItem[]);
    load(): Promise<NotifyInboxItem[]>;
    save(items: NotifyInboxItem[]): Promise<void>;
    clear(): Promise<void>;
}
/**
 * Key/value backed store. Pass an object implementing NotificationManagerKeyValueStorage
 * (for example an AsyncStorage wrapper) or use NotificationManagerAsyncStorageInboxStore.
 */
export declare class NotificationManagerKeyValueInboxStore implements NotificationManagerInboxStore {
    private readonly storageKey;
    private readonly storage;
    constructor(storageKey: string, storage: NotificationManagerKeyValueStorage);
    load(): Promise<NotifyInboxItem[]>;
    save(items: NotifyInboxItem[]): Promise<void>;
    clear(): Promise<void>;
}
/** Inbox store persisted with @react-native-async-storage/async-storage. */
export declare class NotificationManagerAsyncStorageInboxStore extends NotificationManagerKeyValueInboxStore {
    constructor(storageKey?: string, storage?: NotificationManagerKeyValueStorage);
}
export declare function createDefaultInboxStore(storageKey: string): Promise<NotificationManagerInboxStore>;
export declare class NotificationManagerInboxManager {
    private readonly options;
    private items;
    private loaded;
    private loading;
    private syncing;
    private syncedAtValue;
    private errorValue;
    private changesLog;
    private readonly changeListeners;
    private snapshotVersion;
    constructor(options: {
        store: NotificationManagerInboxStore;
        events: NotificationManagerEventBus;
        sync?: NotificationManagerInboxSync;
        maxItems: number;
        storageKey: string;
        enabled: boolean;
        clock: () => Date;
    });
    get isEnabled(): boolean;
    get isLoaded(): boolean;
    get isSyncing(): boolean;
    get lastSyncedAt(): string | null;
    get lastError(): string | null;
    get pendingChanges(): NotificationManagerInboxStateChange[];
    /** Inbox items, newest first. */
    get itemsList(): NotifyInboxItem[];
    get length(): number;
    get isEmpty(): boolean;
    get unreadCount(): number;
    get categories(): string[];
    getVersion(): number;
    subscribe(listener: () => void): () => void;
    private notify;
    itemById(id: string): NotifyInboxItem | undefined;
    load(): Promise<void>;
    private sanitize;
    private sort;
    private trim;
    private persist;
    /**
     * Inserts a payload or updates the existing entry with the same id. Updates
     * keep the original receivedAt, read flag and source so repeated delivery
     * never resurfaces an already-read item as unread or moves it to the top.
     */
    addPayload(payload: NotifyPayload, options?: {
        source?: NotificationManagerInboxSourceValue;
        receivedAt?: Date;
        emitEvent?: boolean;
    }): Promise<NotifyInboxItem | null>;
    markRead(id: string, emitEvent?: boolean): Promise<boolean>;
    markUnread(id: string): Promise<boolean>;
    markAllRead(): Promise<number>;
    remove(id: string): Promise<boolean>;
    clear(): Promise<number>;
    query(options?: {
        category?: string;
        unreadOnly?: boolean;
        page?: number;
        pageSize?: number;
    }): NotifyInboxItem[];
    pageCount(options?: {
        category?: string;
        unreadOnly?: boolean;
        pageSize?: number;
    }): number;
    /**
     * Runs the configured two-way sync. Server deletions and read flags are
     * applied first, then remote items are merged (local read state wins over
     * remote unread; newer received_at wins for payload content). Never throws.
     */
    syncNow(): Promise<NotificationManagerInboxSyncResult | null>;
    /** Drops all in-memory state (used by dispose). */
    dispose(): void;
}
