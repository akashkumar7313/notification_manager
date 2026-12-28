/// Shared value types exchanged between the app-facing SDK and the native
/// NotificationManager engines (Android Kotlin / iOS Swift).
library;

/// Notification permission state reported by the OS.
enum NotificationManagerPermissionStatus {
  granted('granted'),
  denied('denied'),
  notDetermined('not_determined'),

  /// iOS provisional authorization (quiet notifications).
  provisional('provisional'),

  /// The platform could not determine the state (for example Firebase or the
  /// native engine is unavailable).
  unknown('unknown');

  const NotificationManagerPermissionStatus(this.wire);
  final String wire;

  /// Whether notifications may be posted without another prompt.
  bool get isAuthorized => this == granted || this == provisional;

  static NotificationManagerPermissionStatus fromWire(Object? value) {
    for (final status in NotificationManagerPermissionStatus.values) {
      if (status.wire == value) return status;
    }
    return NotificationManagerPermissionStatus.unknown;
  }
}

/// Android notification channel importance. Ignored on iOS (which has no
/// channels); kept in the shared model so one config works on both platforms.
enum NotificationManagerChannelImportance {
  min('min', 1),
  low('low', 2),
  normal('default', 3),
  high('high', 4);

  const NotificationManagerChannelImportance(this.wire, this.androidLevel);
  final String wire;
  final int androidLevel;

  static NotificationManagerChannelImportance fromWire(Object? value) {
    switch (value) {
      case 'min':
        return NotificationManagerChannelImportance.min;
      case 'low':
        return NotificationManagerChannelImportance.low;
      case 'high':
        return NotificationManagerChannelImportance.high;
      case 'default':
      case 'normal':
      case null:
        return NotificationManagerChannelImportance.normal;
      default:
        return NotificationManagerChannelImportance.normal;
    }
  }
}

/// Definition of an Android notification channel. Channel settings are
/// immutable after creation on Android: changing importance or sound later
/// requires a new channel id (documented in `docs/local-notifications.md`).
class NotificationManagerNotificationChannel {
  const NotificationManagerNotificationChannel({
    required this.id,
    required this.name,
    this.description,
    this.importance = NotificationManagerChannelImportance.normal,
    this.sound = 'default',
    this.vibration = true,
    this.lights = true,
    this.badge = true,
  });

  final String id;
  final String name;
  final String? description;
  final NotificationManagerChannelImportance importance;

  /// `default`, `none` or a custom Android raw resource name.
  final String sound;
  final bool vibration;
  final bool lights;
  final bool badge;

  Map<String, Object?> toMap() => <String, Object?>{
    'id': id,
    'name': name,
    'description': description,
    'importance': importance.wire,
    'sound': sound,
    'vibration': vibration,
    'lights': lights,
    'badge': badge,
  };

  factory NotificationManagerNotificationChannel.fromMap(
    Map<String, Object?> map,
  ) {
    return NotificationManagerNotificationChannel(
      id: map['id'] as String? ?? '',
      name: map['name'] as String? ?? '',
      description: map['description'] as String?,
      importance: NotificationManagerChannelImportance.fromWire(
        map['importance'],
      ),
      sound: map['sound'] as String? ?? 'default',
      vibration: map['vibration'] as bool? ?? true,
      lights: map['lights'] as bool? ?? true,
      badge: map['badge'] as bool? ?? true,
    );
  }
}

/// Result of asking the native engine to display a notification immediately.
class NotificationManagerShowResult {
  const NotificationManagerShowResult({
    required this.displayed,
    this.deduped = false,
    this.notificationId,
    this.error,
  });

  final bool displayed;

  /// True when the notification was suppressed by the native dedup ledger.
  final bool deduped;

  /// Stable OS notification identifier chosen by the native engine.
  final String? notificationId;
  final String? error;

  factory NotificationManagerShowResult.fromMap(Map<String, Object?> map) {
    return NotificationManagerShowResult(
      displayed: map['displayed'] == true,
      deduped: map['deduped'] == true,
      notificationId: map['notification_id'] as String?,
      error: map['error'] as String?,
    );
  }
}

/// State of the native audio notification player.
enum NotificationManagerAudioStatus {
  idle('idle'),
  loading('loading'),
  playing('playing'),
  paused('paused'),
  stopped('stopped'),
  completed('completed'),
  error('error');

  const NotificationManagerAudioStatus(this.wire);
  final String wire;

  static NotificationManagerAudioStatus fromWire(Object? value) {
    for (final status in NotificationManagerAudioStatus.values) {
      if (status.wire == value) return status;
    }
    return NotificationManagerAudioStatus.idle;
  }
}

/// Immutable snapshot of the native audio player.
class NotificationManagerAudioNativeState {
  const NotificationManagerAudioNativeState({
    required this.status,
    this.audioId,
    this.url,
    this.title,
    this.artist,
    this.artworkUrl,
    this.positionMs = 0,
    this.durationMs = 0,
    this.errorCode,
    this.errorMessage,
  });

  final NotificationManagerAudioStatus status;
  final String? audioId;
  final String? url;
  final String? title;
  final String? artist;
  final String? artworkUrl;
  final int positionMs;
  final int durationMs;
  final String? errorCode;
  final String? errorMessage;

  bool get isActive =>
      status == NotificationManagerAudioStatus.loading ||
      status == NotificationManagerAudioStatus.playing ||
      status == NotificationManagerAudioStatus.paused;

  Map<String, Object?> toMap() => <String, Object?>{
    'status': status.wire,
    'audio_id': audioId,
    'url': url,
    'title': title,
    'artist': artist,
    'artwork_url': artworkUrl,
    'position_ms': positionMs,
    'duration_ms': durationMs,
    'error_code': errorCode,
    'error_message': errorMessage,
  };

  factory NotificationManagerAudioNativeState.fromMap(
    Map<String, Object?> map,
  ) {
    int intOf(Object? value) =>
        value is int ? value : (value is num ? value.toInt() : 0);
    return NotificationManagerAudioNativeState(
      status: NotificationManagerAudioStatus.fromWire(map['status']),
      audioId: map['audio_id'] as String?,
      url: map['url'] as String?,
      title: map['title'] as String?,
      artist: map['artist'] as String?,
      artworkUrl: map['artwork_url'] as String?,
      positionMs: intOf(map['position_ms']),
      durationMs: intOf(map['duration_ms']),
      errorCode: map['error_code'] as String?,
      errorMessage: map['error_message'] as String?,
    );
  }

  @override
  String toString() =>
      'NotificationManagerAudioNativeState(${status.wire}, id: $audioId, pos: $positionMs/$durationMs'
      '${errorCode == null ? '' : ', error: $errorCode'})';
}

/// Deep-converts platform-channel values into string-keyed maps and lists so
/// the SDK never has to deal with `Map<Object?, Object?>`.
Object? normalizePlatformValue(Object? value) {
  if (value is Map) {
    return <String, Object?>{
      for (final entry in value.entries)
        entry.key.toString(): normalizePlatformValue(entry.value),
    };
  }
  if (value is List) {
    return value.map(normalizePlatformValue).toList(growable: false);
  }
  return value;
}

/// Normalises [value] if it is a map; returns `null` otherwise.
Map<String, Object?>? asStringMap(Object? value) {
  final normalized = normalizePlatformValue(value);
  return normalized is Map<String, Object?> ? normalized : null;
}

/// Normalises a list whose elements are maps, skipping non-map entries.
List<Map<String, Object?>> asMapList(Object? value) {
  final normalized = normalizePlatformValue(value);
  if (normalized is! List<Object?>) return const <Map<String, Object?>>[];
  return normalized.whereType<Map<String, Object?>>().toList(growable: false);
}
