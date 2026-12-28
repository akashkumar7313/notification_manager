import 'payload.dart';

/// Where an inbox entry originated from.
class NotificationManagerInboxSource {
  NotificationManagerInboxSource._();

  static const String fcm = 'fcm';
  static const String background = 'background';
  static const String local = 'local';
  static const String manual = 'manual';
  static const String sync = 'sync';
}

/// A notification stored in the NotificationManager inbox.
class NotifyInboxItem {
  NotifyInboxItem({
    required this.payload,
    required this.receivedAt,
    this.read = false,
    this.source = NotificationManagerInboxSource.fcm,
  });

  /// Normalised payload; its `id` is the inbox key.
  final NotifyPayload payload;

  /// UTC timestamp when the device received the notification.
  final DateTime receivedAt;

  /// Read/unread state.
  final bool read;

  /// Origin, one of [NotificationManagerInboxSource].
  final String source;

  String get id => payload.id;
  String get category => payload.category;

  NotifyInboxItem copyWith({bool? read, DateTime? receivedAt, String? source}) {
    return NotifyInboxItem(
      payload: payload,
      receivedAt: receivedAt ?? this.receivedAt,
      read: read ?? this.read,
      source: source ?? this.source,
    );
  }

  Map<String, Object?> toMap() => <String, Object?>{
    'id': payload.id,
    'payload': payload.toMap(),
    'received_at': formatUtcIso8601(receivedAt),
    'read': read,
    'source': source,
  };

  factory NotifyInboxItem.fromMap(Map<String, Object?> map) {
    final rawPayload = map['payload'];
    final payload = rawPayload is Map
        ? NotifyPayload.fromNormalizedMap(Map<String, Object?>.from(rawPayload))
        : throw const FormatException('Inbox item is missing its payload');
    return NotifyInboxItem(
      payload: payload,
      receivedAt: DateTime.parse(map['received_at'] as String).toUtc(),
      read: map['read'] as bool? ?? false,
      source: map['source'] as String? ?? NotificationManagerInboxSource.fcm,
    );
  }
}
