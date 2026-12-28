import 'constants.dart';
import 'navigation.dart';
import 'validation.dart';

/// Options for the custom in-app presentation of a notification.
class NotifyInAppOptions {
  const NotifyInAppOptions({
    this.enabled,
    this.position,
    this.durationMs,
    this.dismissible,
  });

  /// Whether the custom in-app UI may be used for this notification when the
  /// app is in the foreground. `null` means "use SDK configuration".
  final bool? enabled;

  /// `top` or `bottom` (`NotificationManagerInAppPosition`).
  final String? position;

  /// Auto-dismiss delay in milliseconds. `0` means the message stays until the
  /// user dismisses it. `null` means "use theme default".
  final int? durationMs;

  /// Whether the user may dismiss the message. `null` means "use theme default".
  final bool? dismissible;

  Map<String, Object?> toMap() {
    final map = <String, Object?>{};
    if (enabled != null) map['enabled'] = enabled;
    if (position != null) map['position'] = position;
    if (durationMs != null) map['duration_ms'] = durationMs;
    if (dismissible != null) map['dismissible'] = dismissible;
    return map;
  }
}

/// A normalised, validated NotificationManager notification payload.
class NotifyPayload {
  const NotifyPayload({
    required this.schemaVersion,
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.data,
    required this.actions,
    required this.category,
    required this.priority,
    required this.sound,
    required this.vibration,
    this.image,
    this.icon,
    this.navigation,
    this.channel,
    this.group,
    this.tag,
    this.badge,
    this.style,
    this.inApp,
    this.createdAt,
    this.ttlSeconds,
  });

  final String schemaVersion;
  final String id;
  final String type;
  final String title;
  final String body;
  final String? image;
  final String? icon;
  final NotifyNavigation? navigation;
  final Map<String, String> data;
  final List<NotifyAction> actions;

  /// Inbox category. Defaults to [type] when not supplied.
  final String category;
  final String? channel;
  final String priority;
  final String sound;
  final bool vibration;
  final String? group;
  final String? tag;
  final int? badge;

  /// Requested in-app style; `null` means "derive from [type]".
  final String? style;
  final NotifyInAppOptions? inApp;

  /// UTC creation time parsed from `created_at`.
  final DateTime? createdAt;
  final int? ttlSeconds;

  /// The in-app style to use when none was explicitly provided.
  String get effectiveStyle {
    if (style != null) return style!;
    switch (type) {
      case NotificationManagerTypes.order:
        return NotificationManagerStyles.order;
      case NotificationManagerTypes.chat:
        return NotificationManagerStyles.chat;
      case NotificationManagerTypes.promo:
        return NotificationManagerStyles.promo;
      case NotificationManagerTypes.system:
        return NotificationManagerStyles.material;
      default:
        return NotificationManagerStyles.card;
    }
  }

  /// Returns a copy of this payload with the given fields replaced.
  NotifyPayload copyWith({
    String? schemaVersion,
    String? id,
    String? type,
    String? title,
    String? body,
    String? image,
    String? icon,
    NotifyNavigation? navigation,
    Map<String, String>? data,
    List<NotifyAction>? actions,
    String? category,
    String? channel,
    String? priority,
    String? sound,
    bool? vibration,
    String? group,
    String? tag,
    int? badge,
    String? style,
    NotifyInAppOptions? inApp,
    DateTime? createdAt,
    int? ttlSeconds,
  }) {
    return NotifyPayload(
      schemaVersion: schemaVersion ?? this.schemaVersion,
      id: id ?? this.id,
      type: type ?? this.type,
      title: title ?? this.title,
      body: body ?? this.body,
      image: image ?? this.image,
      icon: icon ?? this.icon,
      navigation: navigation ?? this.navigation,
      data: data ?? this.data,
      actions: actions ?? this.actions,
      category: category ?? this.category,
      channel: channel ?? this.channel,
      priority: priority ?? this.priority,
      sound: sound ?? this.sound,
      vibration: vibration ?? this.vibration,
      group: group ?? this.group,
      tag: tag ?? this.tag,
      badge: badge ?? this.badge,
      style: style ?? this.style,
      inApp: inApp ?? this.inApp,
      createdAt: createdAt ?? this.createdAt,
      ttlSeconds: ttlSeconds ?? this.ttlSeconds,
    );
  }

  /// Whether the payload's `created_at` + `ttl_seconds` window has elapsed.
  bool isExpired(DateTime now) {
    final created = createdAt;
    final ttl = ttlSeconds;
    if (created == null || ttl == null) return false;
    return now.toUtc().isAfter(created.add(Duration(seconds: ttl)));
  }

  /// Canonical normalised map. Key order is part of the cross-language contract
  /// because [NotificationManagerFcmCodec.toFcmMessage] embeds its compact JSON encoding.
  Map<String, Object?> toMap() {
    final map = <String, Object?>{
      'schema_version': schemaVersion,
      'id': id,
      'type': type,
      'title': title,
      'body': body,
    };
    if (image != null) map['image'] = image;
    if (icon != null) map['icon'] = icon;
    if (navigation != null) map['navigation'] = navigation!.toMap();
    map['data'] = Map<String, Object?>.of(data);
    map['actions'] = actions.map((a) => a.toMap()).toList(growable: false);
    map['category'] = category;
    if (channel != null) map['channel'] = channel;
    map['priority'] = priority;
    map['sound'] = sound;
    map['vibration'] = vibration;
    if (group != null) map['group'] = group;
    if (tag != null) map['tag'] = tag;
    if (badge != null) map['badge'] = badge;
    if (style != null) map['style'] = style;
    if (inApp != null) map['in_app'] = inApp!.toMap();
    if (createdAt != null) map['created_at'] = formatUtcIso8601(createdAt!);
    if (ttlSeconds != null) map['ttl_seconds'] = ttlSeconds;
    return map;
  }

  /// Reconstructs a payload from an already-normalised map (for example one
  /// stored in the inbox or produced by [NotifyPayloadParser.parse]).
  factory NotifyPayload.fromNormalizedMap(Map<String, Object?> map) {
    final navigationRaw = map['navigation'];
    final actionsRaw = map['actions'];
    final inAppRaw = map['in_app'];
    final createdRaw = map['created_at'];
    return NotifyPayload(
      schemaVersion:
          map['schema_version'] as String? ?? notificationManagerSchemaVersion,
      id: map['id'] as String,
      type: map['type'] as String,
      title: map['title'] as String,
      body: map['body'] as String,
      image: map['image'] as String?,
      icon: map['icon'] as String?,
      navigation: navigationRaw is Map<Object?, Object?>
          ? NotifyNavigation.fromMap(Map<String, Object?>.from(navigationRaw))
          : null,
      data: map['data'] is Map<Object?, Object?>
          ? Map<String, String>.from(map['data']! as Map<Object?, Object?>)
          : const <String, String>{},
      actions: actionsRaw is List<Object?>
          ? actionsRaw
                .whereType<Map<Object?, Object?>>()
                .map((a) => NotifyAction.fromMap(Map<String, Object?>.from(a)))
                .toList(growable: false)
          : const <NotifyAction>[],
      category: map['category'] as String? ?? map['type'] as String,
      channel: map['channel'] as String?,
      priority:
          map['priority'] as String? ?? NotificationManagerPriority.normal,
      sound: map['sound'] as String? ?? NotificationManagerSound.defaultSound,
      vibration: map['vibration'] as bool? ?? true,
      group: map['group'] as String?,
      tag: map['tag'] as String?,
      badge: map['badge'] as int?,
      style: map['style'] as String?,
      inApp: inAppRaw is Map<Object?, Object?>
          ? NotifyInAppOptions(
              enabled: inAppRaw['enabled'] as bool?,
              position: inAppRaw['position'] as String?,
              durationMs: inAppRaw['duration_ms'] as int?,
              dismissible: inAppRaw['dismissible'] as bool?,
            )
          : null,
      createdAt: createdRaw is String
          ? DateTime.tryParse(createdRaw)?.toUtc()
          : null,
      ttlSeconds: map['ttl_seconds'] as int?,
    );
  }
}

/// Formats a UTC date as `YYYY-MM-DDTHH:MM:SS.sssZ` identically to JavaScript's
/// `Date.prototype.toISOString()`.
String formatUtcIso8601(DateTime value) {
  final utc = value.toUtc();
  String two(int n) => n.toString().padLeft(2, '0');
  String three(int n) => n.toString().padLeft(3, '0');
  return '${utc.year.toString().padLeft(4, '0')}-${two(utc.month)}-${two(utc.day)}'
      'T${two(utc.hour)}:${two(utc.minute)}:${two(utc.second)}'
      '.${three(utc.millisecond)}Z';
}

/// Result of parsing a payload: either a usable [payload] or a list of [errors].
/// [warnings] may be present in both cases.
class NotifyParseResult {
  const NotifyParseResult({
    this.payload,
    this.errors = const <NotificationManagerIssue>[],
    this.warnings = const <NotificationManagerIssue>[],
  });

  final NotifyPayload? payload;
  final List<NotificationManagerIssue> errors;
  final List<NotificationManagerIssue> warnings;

  bool get isValid => payload != null && errors.isEmpty;

  /// First error, convenient for events/logging.
  NotificationManagerIssue? get firstError =>
      errors.isEmpty ? null : errors.first;
}
