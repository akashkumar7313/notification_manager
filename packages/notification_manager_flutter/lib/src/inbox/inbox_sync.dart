import 'package:notification_manager_protocol/notification_manager_protocol.dart';

/// A local inbox state change queued for the next sync.
class NotificationManagerInboxStateChange {
  const NotificationManagerInboxStateChange({
    required this.id,
    this.read = false,
    this.deleted = false,
  });

  final String id;
  final bool read;
  final bool deleted;

  Map<String, Object?> toMap() => <String, Object?>{
    'id': id,
    'read': read,
    'deleted': deleted,
  };

  factory NotificationManagerInboxStateChange.fromMap(
    Map<String, Object?> map,
  ) {
    return NotificationManagerInboxStateChange(
      id: map['id'] as String? ?? '',
      read: map['read'] == true,
      deleted: map['deleted'] == true,
    );
  }
}

/// Snapshot sent to the developer's backend by [NotificationManagerInboxSync.sync].
class NotificationManagerInboxSyncRequest {
  const NotificationManagerInboxSyncRequest({
    required this.items,
    this.changes = const <NotificationManagerInboxStateChange>[],
    this.since,
  });

  /// Local inbox items, newest first.
  final List<NotifyInboxItem> items;

  /// Unacknowledged local read/delete operations since the last successful sync.
  final List<NotificationManagerInboxStateChange> changes;

  /// `syncedAt` of the last successful sync, if any.
  final DateTime? since;
}

/// Response from the developer's backend.
class NotificationManagerInboxSyncResult {
  const NotificationManagerInboxSyncResult({
    this.items = const <NotifyInboxItem>[],
    this.changes = const <NotificationManagerInboxStateChange>[],
    this.syncedAt,
  });

  /// Remote items to merge into the local inbox (upsert by id; local read state
  /// and the newer `receivedAt` win).
  final List<NotifyInboxItem> items;

  /// Server-side read/delete changes to apply locally.
  final List<NotificationManagerInboxStateChange> changes;

  /// Server time of this sync; stored and sent back as `since` next time.
  final DateTime? syncedAt;
}

/// Optional two-way inbox synchronisation interface. NotificationManager ships no backend
/// client; implement this against your own API. Exceptions are caught by the
/// inbox manager, which emits `inbox_sync_failed` and keeps local state.
abstract class NotificationManagerInboxSync {
  Future<NotificationManagerInboxSyncResult> sync(
    NotificationManagerInboxSyncRequest request,
  );
}
