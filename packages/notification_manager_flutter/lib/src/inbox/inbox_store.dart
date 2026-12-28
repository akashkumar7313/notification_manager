import 'dart:convert';

import 'package:notification_manager_protocol/notification_manager_protocol.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Persistence contract for the NotificationManager inbox.
abstract class NotificationManagerInboxStore {
  /// Loads persisted items. Corrupt or missing data must yield an empty list,
  /// never an exception.
  Future<List<NotifyInboxItem>> load();

  Future<void> save(List<NotifyInboxItem> items);

  Future<void> clear();
}

/// Non-persistent store for tests and ephemeral usage.
class NotificationManagerMemoryInboxStore
    implements NotificationManagerInboxStore {
  NotificationManagerMemoryInboxStore([List<NotifyInboxItem>? initial])
    : _serialized = <String>[
        for (final NotifyInboxItem item in initial ?? const <NotifyInboxItem>[])
          _encode(item),
      ];

  List<String> _serialized;

  static String _encode(NotifyInboxItem item) => _jsonEncode(item.toMap());

  @override
  Future<List<NotifyInboxItem>> load() async {
    final List<NotifyInboxItem> items = <NotifyInboxItem>[];
    for (final String raw in _serialized) {
      final NotifyInboxItem? item = _decodeItem(raw);
      if (item != null) items.add(item);
    }
    return items;
  }

  @override
  Future<void> save(List<NotifyInboxItem> items) async {
    _serialized = items.map(_encode).toList(growable: false);
  }

  @override
  Future<void> clear() async {
    _serialized = <String>[];
  }
}

/// SharedPreferences-backed inbox store. The whole inbox is stored as one JSON
/// array under [storageKey]. Partially corrupt entries are skipped.
class NotificationManagerSharedPreferencesInboxStore
    implements NotificationManagerInboxStore {
  NotificationManagerSharedPreferencesInboxStore({
    this.storageKey = 'notification_manager_inbox_v1',
    Future<SharedPreferences> Function()? preferencesFactory,
  }) : _preferencesFactory =
           preferencesFactory ?? SharedPreferences.getInstance;

  final String storageKey;
  final Future<SharedPreferences> Function() _preferencesFactory;

  @override
  Future<List<NotifyInboxItem>> load() async {
    try {
      final SharedPreferences prefs = await _preferencesFactory();
      final String? raw = prefs.getString(storageKey);
      if (raw == null || raw.isEmpty) return <NotifyInboxItem>[];
      final Object? decoded = _jsonDecode(raw);
      if (decoded is! List<Object?>) return <NotifyInboxItem>[];
      final List<NotifyInboxItem> items = <NotifyInboxItem>[];
      for (final Object? entry in decoded) {
        if (entry is! Map<Object?, Object?>) continue;
        final NotifyInboxItem? item = _decodeMap(entry);
        if (item != null) items.add(item);
      }
      return items;
    } catch (_) {
      return <NotifyInboxItem>[];
    }
  }

  @override
  Future<void> save(List<NotifyInboxItem> items) async {
    final SharedPreferences prefs = await _preferencesFactory();
    await prefs.setString(
      storageKey,
      _jsonEncode(items.map((NotifyInboxItem i) => i.toMap()).toList()),
    );
  }

  @override
  Future<void> clear() async {
    final SharedPreferences prefs = await _preferencesFactory();
    await prefs.remove(storageKey);
  }
}

// Kept as top-level helpers so the store has a single import surface for
// dart:convert while remaining easy to test with a custom preferences factory.
String _jsonEncode(Object? value) => _codec.encode(value);
Object? _jsonDecode(String source) => _codec.decode(source);
const JsonCodec _codec = JsonCodec();

NotifyInboxItem? _decodeItem(String raw) {
  try {
    final Object? decoded = _jsonDecode(raw);
    return decoded is Map<Object?, Object?> ? _decodeMap(decoded) : null;
  } catch (_) {
    return null;
  }
}

NotifyInboxItem? _decodeMap(Map<Object?, Object?> map) {
  try {
    return NotifyInboxItem.fromMap(Map<String, Object?>.from(map));
  } catch (_) {
    return null;
  }
}
