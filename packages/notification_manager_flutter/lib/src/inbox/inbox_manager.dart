import 'package:flutter/foundation.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../events.dart';
import 'inbox_store.dart';
import 'inbox_sync.dart';

/// Local notification history: persistence, read/unread state, deletion,
/// category filtering, pagination and optional two-way sync.
///
/// Listen to this [ChangeNotifier] (or use `AnimatedBuilder` /
/// `ListenableBuilder`) to rebuild inbox UIs. Items are kept newest first.
class NotificationManagerInboxManager extends ChangeNotifier {
  NotificationManagerInboxManager({
    required this._store,
    required this._events,
    this.sync,
    this.maxItems = 200,
    this.storageKey = 'notification_manager_inbox_v1',
    this.enabled = true,
    DateTime Function()? clock,
  }) : assert(maxItems > 0, 'maxItems must be positive'),
       _clock = clock ?? DateTime.now;

  final NotificationManagerInboxStore _store;
  final NotificationManagerEventBus _events;
  final DateTime Function() _clock;

  /// Optional sync backend; when `null`, [sync] is a no-op returning `null`.
  final NotificationManagerInboxSync? sync;

  /// Maximum number of items kept; the oldest items are trimmed.
  final int maxItems;
  final String storageKey;

  /// When `false` the inbox is a read-only empty view and all mutations are
  /// ignored.
  final bool enabled;

  final List<NotifyInboxItem> _items = <NotifyInboxItem>[];
  final List<NotificationManagerInboxStateChange> _pendingChanges =
      <NotificationManagerInboxStateChange>[];

  bool _loaded = false;
  bool _syncInProgress = false;
  bool _disposed = false;
  DateTime? _lastSyncedAt;
  String? _lastError;

  bool get isLoaded => _loaded;
  bool get isSyncing => _syncInProgress;
  DateTime? get lastSyncedAt => _lastSyncedAt;

  /// Last storage or sync error message, if any. Cleared on the next success.
  String? get lastError => _lastError;

  /// Pending unacknowledged state changes (diagnostics/tests).
  List<NotificationManagerInboxStateChange> get pendingChanges =>
      List<NotificationManagerInboxStateChange>.unmodifiable(_pendingChanges);

  /// All items, newest first.
  List<NotifyInboxItem> get items => List<NotifyInboxItem>.unmodifiable(_items);

  int get length => _items.length;
  bool get isEmpty => _items.isEmpty;

  int get unreadCount => _items.where((NotifyInboxItem i) => !i.read).length;

  /// Distinct categories present in the inbox, sorted alphabetically.
  List<String> get categories {
    final Set<String> set = <String>{
      for (final NotifyInboxItem i in _items) i.category,
    };
    final List<String> sorted = set.toList()..sort();
    return sorted;
  }

  NotifyInboxItem? itemById(String id) {
    for (final NotifyInboxItem item in _items) {
      if (item.id == id) return item;
    }
    return null;
  }

  /// Loads persisted items. Safe to call multiple times; only the first call
  /// reads from the store.
  Future<void> load() async {
    if (_loaded) return;
    if (!enabled) {
      _loaded = true;
      return;
    }
    try {
      final List<NotifyInboxItem> stored = await _store.load();
      _items
        ..clear()
        ..addAll(stored);
      _sort();
      _trim();
      _lastError = null;
    } catch (error) {
      _lastError = 'load_failed: ${error.runtimeType}';
    }
    _loaded = true;
    _notify();
  }

  /// Inserts [payload] or updates the existing entry with the same id.
  ///
  /// Updating keeps the original `receivedAt`, `read` flag and source so a
  /// repeated delivery never resurfaces an already-read notification as unread
  /// or moves it to the top. Returns the stored item.
  Future<NotifyInboxItem?> addPayload(
    NotifyPayload payload, {
    String source = NotificationManagerInboxSource.fcm,
    DateTime? receivedAt,
    bool emitEvent = true,
  }) async {
    if (!enabled) return null;
    final int existingIndex = _items.indexWhere(
      (NotifyInboxItem i) => i.id == payload.id,
    );
    final NotifyInboxItem stored;
    final bool updated;
    if (existingIndex >= 0) {
      final NotifyInboxItem existing = _items[existingIndex];
      stored = NotifyInboxItem(
        payload: payload,
        receivedAt: existing.receivedAt,
        read: existing.read,
        source: existing.source,
      );
      _items[existingIndex] = stored;
      updated = true;
    } else {
      stored = NotifyInboxItem(
        payload: payload,
        receivedAt: (receivedAt ?? _clock()).toUtc(),
        source: source,
      );
      _items.add(stored);
      _sort();
      _trim();
      updated = false;
    }
    await _persist();
    _notify();
    if (emitEvent) {
      _events.emitNamed(
        NotificationManagerEventNames.inboxUpdated,
        notificationId: payload.id,
        attributes: <String, Object?>{
          'action': updated ? 'updated' : 'added',
          'source': source,
          'unread': unreadCount,
          'total': _items.length,
        },
      );
    }
    return stored;
  }

  /// Marks one item as read. Returns `true` when the state changed.
  Future<bool> markRead(String id, {bool emitEvent = true}) async {
    if (!enabled) return false;
    final int index = _items.indexWhere((NotifyInboxItem i) => i.id == id);
    if (index < 0 || _items[index].read) return false;
    _items[index] = _items[index].copyWith(read: true);
    _pendingChanges.add(
      NotificationManagerInboxStateChange(id: id, read: true),
    );
    await _persist();
    _notify();
    if (emitEvent) {
      _events.emitNamed(
        NotificationManagerEventNames.notificationRead,
        notificationId: id,
        attributes: <String, Object?>{'source': 'inbox', 'unread': unreadCount},
      );
    }
    return true;
  }

  /// Marks one item as unread. Returns `true` when the state changed.
  Future<bool> markUnread(String id) async {
    if (!enabled) return false;
    final int index = _items.indexWhere((NotifyInboxItem i) => i.id == id);
    if (index < 0 || !_items[index].read) return false;
    _items[index] = _items[index].copyWith(read: false);
    await _persist();
    _notify();
    _events.emitNamed(
      NotificationManagerEventNames.inboxUpdated,
      notificationId: id,
      attributes: <String, Object?>{
        'action': 'marked_unread',
        'unread': unreadCount,
      },
    );
    return true;
  }

  /// Marks every unread item as read. Returns the number changed.
  Future<int> markAllRead() async {
    if (!enabled) return 0;
    int changed = 0;
    for (int i = 0; i < _items.length; i++) {
      if (!_items[i].read) {
        _items[i] = _items[i].copyWith(read: true);
        _pendingChanges.add(
          NotificationManagerInboxStateChange(id: _items[i].id, read: true),
        );
        changed++;
      }
    }
    if (changed == 0) return 0;
    await _persist();
    _notify();
    _events.emitNamed(
      NotificationManagerEventNames.inboxUpdated,
      attributes: <String, Object?>{
        'action': 'marked_all_read',
        'changed': changed,
        'unread': 0,
      },
    );
    return changed;
  }

  /// Deletes one item. Returns `true` when an item was removed.
  Future<bool> remove(String id) async {
    if (!enabled) return false;
    final int index = _items.indexWhere((NotifyInboxItem i) => i.id == id);
    if (index < 0) return false;
    _items.removeAt(index);
    _pendingChanges.add(
      NotificationManagerInboxStateChange(id: id, deleted: true),
    );
    await _persist();
    _notify();
    _events.emitNamed(
      NotificationManagerEventNames.notificationDeleted,
      notificationId: id,
      attributes: <String, Object?>{'source': 'inbox', 'total': _items.length},
    );
    return true;
  }

  /// Removes every item. Returns the number removed.
  Future<int> clear() async {
    if (!enabled) return 0;
    final int removed = _items.length;
    if (removed == 0) return 0;
    for (final NotifyInboxItem item in _items) {
      _pendingChanges.add(
        NotificationManagerInboxStateChange(id: item.id, deleted: true),
      );
    }
    _items.clear();
    await _persist();
    _notify();
    _events.emitNamed(
      NotificationManagerEventNames.inboxCleared,
      attributes: <String, Object?>{'removed': removed},
    );
    return removed;
  }

  /// Filtered, paginated view of the inbox.
  ///
  /// [category] matches [NotifyInboxItem.category] exactly. [unreadOnly]
  /// restricts to unread items. [page] is zero-based; [pageSize] must be
  /// positive.
  List<NotifyInboxItem> query({
    String? category,
    bool? unreadOnly,
    int page = 0,
    int pageSize = 20,
  }) {
    if (!enabled || page < 0 || pageSize <= 0) return const <NotifyInboxItem>[];
    final List<NotifyInboxItem> filtered = _items
        .where((NotifyInboxItem i) {
          if (category != null && i.category != category) return false;
          if (unreadOnly == true && i.read) return false;
          return true;
        })
        .toList(growable: false);
    final int start = page * pageSize;
    if (start >= filtered.length) return const <NotifyInboxItem>[];
    final int end = (start + pageSize).clamp(0, filtered.length);
    return filtered.sublist(start, end);
  }

  /// Number of pages for the given filter (0 when empty).
  int pageCount({String? category, bool? unreadOnly, int pageSize = 20}) {
    if (!enabled || pageSize <= 0) return 0;
    final int count = _items.where((NotifyInboxItem i) {
      if (category != null && i.category != category) return false;
      if (unreadOnly == true && i.read) return false;
      return true;
    }).length;
    return (count + pageSize - 1) ~/ pageSize;
  }

  /// Runs [sync] against the configured [NotificationManagerInboxSync]. Returns the raw
  /// result, or `null` when sync is unavailable, disabled, already running or
  /// failed. Never throws.
  Future<NotificationManagerInboxSyncResult?> syncNow() async {
    final NotificationManagerInboxSync? backend = sync;
    if (!enabled || backend == null || _syncInProgress) return null;
    _syncInProgress = true;
    _notify();
    try {
      final NotificationManagerInboxSyncResult result = await backend.sync(
        NotificationManagerInboxSyncRequest(
          items: List<NotifyInboxItem>.of(_items),
          changes: List<NotificationManagerInboxStateChange>.of(
            _pendingChanges,
          ),
          since: _lastSyncedAt,
        ),
      );
      // Apply server state changes first so merged items respect them.
      final Set<String> readByServer = <String>{};
      final Set<String> deletedByServer = <String>{};
      for (final NotificationManagerInboxStateChange change in result.changes) {
        if (change.id.isEmpty) continue;
        if (change.deleted) {
          deletedByServer.add(change.id);
          _items.removeWhere((NotifyInboxItem i) => i.id == change.id);
        } else if (change.read) {
          readByServer.add(change.id);
        }
      }
      for (int i = 0; i < _items.length; i++) {
        final NotifyInboxItem local = _items[i];
        if (readByServer.contains(local.id) && !local.read) {
          _items[i] = local.copyWith(read: true);
        }
      }
      for (final NotifyInboxItem remote in result.items) {
        if (deletedByServer.contains(remote.id)) continue;
        final int index = _items.indexWhere(
          (NotifyInboxItem i) => i.id == remote.id,
        );
        if (index >= 0) {
          final NotifyInboxItem local = _items[index];
          final bool useRemote = remote.receivedAt.toUtc().isAfter(
            local.receivedAt.toUtc(),
          );
          _items[index] = NotifyInboxItem(
            payload: useRemote ? remote.payload : local.payload,
            receivedAt: useRemote
                ? remote.receivedAt.toUtc()
                : local.receivedAt,
            read: local.read || remote.read || readByServer.contains(remote.id),
            source: useRemote ? remote.source : local.source,
          );
        } else {
          _items.add(
            NotifyInboxItem(
              payload: remote.payload,
              receivedAt: remote.receivedAt.toUtc(),
              read: remote.read || readByServer.contains(remote.id),
              source: remote.source,
            ),
          );
        }
      }
      _sort();
      _trim();
      _pendingChanges.clear();
      _lastSyncedAt = (result.syncedAt ?? _clock()).toUtc();
      _lastError = null;
      await _persist();
      _notify();
      _events.emitNamed(
        NotificationManagerEventNames.inboxSynced,
        attributes: <String, Object?>{
          'received': result.items.length,
          'applied_changes': result.changes.length,
          'unread': unreadCount,
          'total': _items.length,
        },
      );
      return result;
    } catch (error) {
      _lastError = 'sync_failed: ${error.runtimeType}';
      _notify();
      _events.emitNamed(
        NotificationManagerEventNames.inboxSyncFailed,
        attributes: <String, Object?>{
          'error_type': error.runtimeType.toString(),
        },
      );
      return null;
    } finally {
      _syncInProgress = false;
      _notify();
    }
  }

  void _sort() {
    _items.sort((NotifyInboxItem a, NotifyInboxItem b) {
      final int byTime = b.receivedAt.compareTo(a.receivedAt);
      if (byTime != 0) return byTime;
      return a.id.compareTo(b.id);
    });
  }

  void _trim() {
    while (_items.length > maxItems) {
      _items.removeLast();
    }
  }

  Future<void> _persist() async {
    try {
      await _store.save(List<NotifyInboxItem>.of(_items));
      _lastError = _lastError?.startsWith('persist_failed') == true
          ? null
          : _lastError;
    } catch (error) {
      // Persistence failures must never crash notification handling; the
      // in-memory state remains authoritative for this session.
      _lastError = 'persist_failed: ${error.runtimeType}';
    }
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
