import 'dart:convert';

import 'constants.dart';
import 'navigation.dart';
import 'payload.dart';
import 'validation.dart';

/// Strict-but-forgiving parser for NotificationManager payload v1.0.
///
/// * Missing or invalid *required* fields produce errors; no payload is returned.
/// * Invalid *optional* fields are dropped with warnings and the rest of the
///   notification is still delivered.
/// * Unknown fields are ignored with warnings (forward compatibility).
class NotifyPayloadParser {
  const NotifyPayloadParser._();

  static const Set<String> _knownTopLevel = {
    'schema_version',
    'id',
    'type',
    'title',
    'body',
    'image',
    'icon',
    'navigation',
    'data',
    'actions',
    'category',
    'channel',
    'priority',
    'sound',
    'vibration',
    'group',
    'tag',
    'badge',
    'style',
    'in_app',
    'created_at',
    'ttl_seconds',
  };

  static const Set<String> _knownNavigation = {'route', 'params', 'deep_link'};
  static const Set<String> _knownAction = {
    'id',
    'title',
    'destructive',
    'navigation',
  };
  static const Set<String> _knownInApp = {
    'enabled',
    'position',
    'duration_ms',
    'dismissible',
  };

  static final RegExp _dataKey = RegExp(r'^[A-Za-z0-9_.\-]{1,64}$');
  static final RegExp _iso8601 = RegExp(
    r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+\-]\d{2}:?\d{2})$',
  );

  /// Parses a JSON string, or a decoded map/list, into a [NotifyParseResult].
  static NotifyParseResult parse(
    Object? input, {
    NotificationManagerProtocolOptions options =
        const NotificationManagerProtocolOptions(),
    DateTime? now,
    bool checkExpiry = false,
  }) {
    Object? decoded;
    if (input is String) {
      try {
        decoded = jsonDecode(input);
      } on FormatException catch (e) {
        return NotifyParseResult(
          errors: [
            NotificationManagerIssue(
              code: NotificationManagerErrorCodes.invalidJson,
              path: r'$',
              message: 'Payload is not valid JSON: ${e.message}',
            ),
          ],
        );
      }
    } else {
      decoded = input;
    }

    final ctx = _Context();
    if (decoded is! Map) {
      ctx.error(
        NotificationManagerErrorCodes.payloadNotObject,
        r'$',
        'Payload must be a JSON object',
      );
      return ctx.result();
    }
    final raw = Map<String, Object?>.from(decoded);

    final rawBytes = utf8.encode(jsonEncode(raw)).length;
    if (rawBytes > NotificationManagerPayloadLimits.maxRawBytes) {
      ctx.error(
        NotificationManagerErrorCodes.payloadTooLarge,
        r'$',
        'Payload is $rawBytes bytes; maximum is ${NotificationManagerPayloadLimits.maxRawBytes}',
      );
      return ctx.result();
    }

    final out = <String, Object?>{};

    // ---- schema_version -------------------------------------------------
    final sv = raw['schema_version'];
    if (sv == null) {
      out['schema_version'] = notificationManagerSchemaVersion;
      ctx.warn(
        NotificationManagerWarningCodes.schemaVersionDefaulted,
        'schema_version',
        'schema_version missing; assuming "$notificationManagerSchemaVersion"',
      );
    } else if (sv is! String) {
      ctx.error(
        NotificationManagerErrorCodes.invalidType,
        'schema_version',
        'schema_version must be a string',
      );
    } else if (sv != notificationManagerSchemaVersion) {
      ctx.error(
        NotificationManagerErrorCodes.unsupportedSchemaVersion,
        'schema_version',
        'Unsupported schema_version "$sv" (supported: "$notificationManagerSchemaVersion")',
      );
    } else {
      out['schema_version'] = sv;
    }

    // ---- required strings ----------------------------------------------
    final id = _requiredString(
      raw,
      'id',
      ctx,
      maxLength: NotificationManagerPayloadLimits.maxIdLength,
    );
    if (id != null && !NotificationManagerPatterns.id.hasMatch(id.value)) {
      ctx.error(
        NotificationManagerErrorCodes.invalidFormat,
        'id',
        'id may only contain letters, digits, "_", ".", ":" and "-"',
      );
    } else if (id != null) {
      out['id'] = id.value;
    }

    final type = _requiredString(
      raw,
      'type',
      ctx,
      maxLength: NotificationManagerPayloadLimits.maxTypeLength,
    );
    if (type != null &&
        !NotificationManagerPatterns.type.hasMatch(type.value)) {
      ctx.error(
        NotificationManagerErrorCodes.invalidFormat,
        'type',
        'type may only contain letters, digits, "_", "." and "-"',
      );
    } else if (type != null) {
      out['type'] = type.value;
    }

    final title = _requiredString(
      raw,
      'title',
      ctx,
      maxLength: NotificationManagerPayloadLimits.maxTitleLength,
    );
    if (title != null) out['title'] = title.value;

    final body = _requiredString(
      raw,
      'body',
      ctx,
      maxLength: NotificationManagerPayloadLimits.maxBodyLength,
    );
    if (body != null) out['body'] = body.value;

    // ---- image / icon ---------------------------------------------------
    final image = raw['image'];
    if (image != null) {
      if (image is String &&
          NotifyLinkPolicy.isAllowedImageUrl(
            image,
            allowInsecureUrls: options.allowInsecureUrls,
          )) {
        out['image'] = image;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'image',
          'image must be an https URL without credentials (max ${NotificationManagerPayloadLimits.maxUrlLength} chars); field dropped',
        );
      }
    }

    final icon = raw['icon'];
    if (icon != null) {
      if (icon is String &&
          icon.length <= NotificationManagerPayloadLimits.maxIconLength &&
          NotificationManagerPatterns.slug.hasMatch(icon)) {
        out['icon'] = icon;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'icon',
          'icon must match ${NotificationManagerPatterns.slug.pattern}; field dropped',
        );
      }
    }

    // ---- navigation -----------------------------------------------------
    final navigation = _parseNavigation(
      raw['navigation'],
      'navigation',
      ctx,
      options,
    );
    if (navigation != null) out['navigation'] = navigation;

    // ---- data -----------------------------------------------------------
    out['data'] = _parseStringMap(
      raw['data'],
      'data',
      ctx,
      maxEntries: NotificationManagerPayloadLimits.maxDataEntries,
      keyPattern: _dataKey,
      maxValueLength: NotificationManagerPayloadLimits.maxDataValueLength,
    );

    // ---- actions --------------------------------------------------------
    out['actions'] = _parseActions(raw['actions'], ctx, options);

    // ---- simple optional scalar/enum fields -----------------------------
    final typeValue = type?.value;
    String? category;
    final rawCategory = raw['category'];
    if (rawCategory != null) {
      if (rawCategory is String &&
          rawCategory.length <= 64 &&
          NotificationManagerPatterns.slug.hasMatch(rawCategory)) {
        category = rawCategory;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'category',
          'category must be a slug (max 64 chars); defaulting to type',
        );
      }
    }
    out['category'] = category ?? typeValue ?? '';

    _optionalSlug(
      raw['channel'],
      'channel',
      64,
      ctx,
      apply: (v) => out['channel'] = v,
    );

    final priority = _optionalEnum(
      raw['priority'],
      'priority',
      NotificationManagerPriority.all,
      'normal',
      ctx,
    );
    out['priority'] = priority;

    final sound = _optionalSound(raw['sound'], ctx);
    out['sound'] = sound;

    final vibration = _optionalBool(raw['vibration'], 'vibration', true, ctx);
    out['vibration'] = vibration;

    _optionalSlug(
      raw['group'],
      'group',
      64,
      ctx,
      apply: (v) => out['group'] = v,
    );
    _optionalPattern(
      raw['tag'],
      'tag',
      NotificationManagerPatterns.tag,
      NotificationManagerPayloadLimits.maxTagLength,
      ctx,
      apply: (v) => out['tag'] = v,
    );

    final badge = raw['badge'];
    if (badge != null) {
      final n = _asInt(badge);
      if (n != null &&
          n >= 0 &&
          n <= NotificationManagerPayloadLimits.maxBadge) {
        out['badge'] = n;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'badge',
          'badge must be an integer between 0 and ${NotificationManagerPayloadLimits.maxBadge}',
        );
      }
    }

    _optionalEnum(
      raw['style'],
      'style',
      NotificationManagerStyles.all,
      null,
      ctx,
      apply: (v) {
        out['style'] = v;
      },
    );

    // ---- in_app ---------------------------------------------------------
    final inApp = _parseInApp(raw['in_app'], ctx);
    if (inApp != null) out['in_app'] = inApp;

    // ---- created_at / ttl_seconds ---------------------------------------
    DateTime? createdAt;
    final rawCreated = raw['created_at'];
    if (rawCreated != null) {
      if (rawCreated is String && _iso8601.hasMatch(rawCreated)) {
        final parsed = DateTime.tryParse(rawCreated);
        if (parsed != null) {
          createdAt = parsed.toUtc();
          out['created_at'] = formatUtcIso8601(createdAt);
        }
      }
      if (createdAt == null) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'created_at',
          'created_at must be an ISO-8601 timestamp with timezone (e.g. 2026-01-01T10:00:00Z)',
        );
      }
    }

    int? ttlSeconds;
    final rawTtl = raw['ttl_seconds'];
    if (rawTtl != null) {
      final n = _asInt(rawTtl);
      if (n != null &&
          n >= NotificationManagerPayloadLimits.minTtlSeconds &&
          n <= NotificationManagerPayloadLimits.maxTtlSeconds) {
        ttlSeconds = n;
        out['ttl_seconds'] = n;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'ttl_seconds',
          'ttl_seconds must be an integer between ${NotificationManagerPayloadLimits.minTtlSeconds} and ${NotificationManagerPayloadLimits.maxTtlSeconds}',
        );
      }
    }

    // ---- unknown top-level fields ---------------------------------------
    for (final key in raw.keys) {
      if (!_knownTopLevel.contains(key)) {
        ctx.warn(
          NotificationManagerWarningCodes.unknownField,
          key,
          'Unknown field "$key" ignored',
        );
      }
    }

    // ---- expiry ----------------------------------------------------------
    if (checkExpiry && now != null && createdAt != null && ttlSeconds != null) {
      if (now.toUtc().isAfter(createdAt.add(Duration(seconds: ttlSeconds)))) {
        ctx.error(
          NotificationManagerErrorCodes.payloadExpired,
          'created_at',
          'Notification expired at ${formatUtcIso8601(createdAt.add(Duration(seconds: ttlSeconds)))}',
        );
      }
    }

    if (ctx.errors.isNotEmpty) return ctx.result();

    // ---- advisory FCM size warning --------------------------------------
    final compactBytes = utf8.encode(jsonEncode(out)).length;
    if (compactBytes > NotificationManagerPayloadLimits.fcmSafeBytes) {
      ctx.warn(
        NotificationManagerWarningCodes.payloadCloseToFcmLimit,
        r'$',
        'Normalised payload is $compactBytes bytes; keep notification_manager_payload under '
            '${NotificationManagerPayloadLimits.fcmSafeBytes} bytes so the full FCM message stays within 4096 bytes',
      );
    }

    return NotifyParseResult(
      payload: NotifyPayload.fromNormalizedMap(out),
      warnings: ctx.warnings,
    );
  }

  // ---------------------------------------------------------------------------
  // Field helpers
  // ---------------------------------------------------------------------------

  static _ParsedString? _requiredString(
    Map<String, Object?> raw,
    String key,
    _Context ctx, {
    required int maxLength,
  }) {
    final value = raw[key];
    if (value == null) {
      ctx.error(
        NotificationManagerErrorCodes.missingRequired,
        key,
        'Missing required field "$key"',
      );
      return null;
    }
    if (value is! String) {
      ctx.error(
        NotificationManagerErrorCodes.invalidType,
        key,
        '"$key" must be a string',
      );
      return null;
    }
    if (value.trim().isEmpty) {
      ctx.error(
        NotificationManagerErrorCodes.emptyValue,
        key,
        '"$key" must not be empty',
      );
      return null;
    }
    if (value.length > maxLength) {
      ctx.error(
        NotificationManagerErrorCodes.tooLong,
        key,
        '"$key" is longer than $maxLength characters',
      );
      return null;
    }
    return _ParsedString(value);
  }

  static String? _optionalSlug(
    Object? rawValue,
    String path,
    int maxLength,
    _Context ctx, {
    required void Function(String value) apply,
  }) {
    if (rawValue == null) return null;
    if (rawValue is String &&
        rawValue.isNotEmpty &&
        rawValue.length <= maxLength &&
        NotificationManagerPatterns.slug.hasMatch(rawValue)) {
      apply(rawValue);
      return rawValue;
    }
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      path,
      '"$path" must match ${NotificationManagerPatterns.slug.pattern} (max $maxLength chars); field dropped',
    );
    return null;
  }

  static String? _optionalPattern(
    Object? rawValue,
    String path,
    RegExp pattern,
    int maxLength,
    _Context ctx, {
    required void Function(String value) apply,
  }) {
    if (rawValue == null) return null;
    if (rawValue is String &&
        rawValue.isNotEmpty &&
        rawValue.length <= maxLength &&
        pattern.hasMatch(rawValue)) {
      apply(rawValue);
      return rawValue;
    }
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      path,
      '"$path" has an invalid format (max $maxLength chars); field dropped',
    );
    return null;
  }

  static String _optionalEnum(
    Object? rawValue,
    String path,
    Set<String> allowed,
    String? fallback,
    _Context ctx, {
    void Function(String value)? apply,
  }) {
    if (rawValue == null) return fallback ?? '';
    if (rawValue is String && allowed.contains(rawValue)) {
      apply?.call(rawValue);
      return rawValue;
    }
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      path,
      '"$path" must be one of ${allowed.join(', ')}; ${fallback == null ? 'field dropped' : 'using "$fallback"'}',
    );
    return fallback ?? '';
  }

  static bool _optionalBool(
    Object? rawValue,
    String path,
    bool fallback,
    _Context ctx,
  ) {
    if (rawValue == null) return fallback;
    if (rawValue is bool) return rawValue;
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      path,
      '"$path" must be a boolean; using $fallback',
    );
    return fallback;
  }

  static String _optionalSound(Object? rawValue, _Context ctx) {
    if (rawValue == null) return NotificationManagerSound.defaultSound;
    if (rawValue is String &&
        rawValue.isNotEmpty &&
        rawValue.length <= 64 &&
        (rawValue == NotificationManagerSound.defaultSound ||
            rawValue == NotificationManagerSound.none ||
            NotificationManagerPatterns.sound.hasMatch(rawValue))) {
      return rawValue;
    }
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      'sound',
      'sound must be "default", "none" or a sound name matching ${NotificationManagerPatterns.sound.pattern}; using "default"',
    );
    return NotificationManagerSound.defaultSound;
  }

  static int? _asInt(Object? value) {
    if (value is int) return value;
    if (value is double &&
        value.isFinite &&
        value == value.truncateToDouble()) {
      return value.toInt();
    }
    return null;
  }

  /// Coerces scalars to string the same way in Dart and TypeScript.
  static String? _coerceScalar(
    Object? value,
    String path,
    _Context ctx, {
    bool warnOnCoerce = true,
  }) {
    if (value is String) return value;
    if (value is bool) {
      if (warnOnCoerce) {
        ctx.warn(
          NotificationManagerWarningCodes.coercedToString,
          path,
          'Non-string value coerced to string',
        );
      }
      return value ? 'true' : 'false';
    }
    if (value is int) {
      if (warnOnCoerce) {
        ctx.warn(
          NotificationManagerWarningCodes.coercedToString,
          path,
          'Non-string value coerced to string',
        );
      }
      return value.toString();
    }
    if (value is double) {
      if (value.isFinite && value == value.truncateToDouble()) {
        if (warnOnCoerce) {
          ctx.warn(
            NotificationManagerWarningCodes.coercedToString,
            path,
            'Non-string value coerced to string',
          );
        }
        return value.toInt().toString();
      }
      if (value.isFinite) {
        if (warnOnCoerce) {
          ctx.warn(
            NotificationManagerWarningCodes.coercedToString,
            path,
            'Non-string value coerced to string',
          );
        }
        return value.toString();
      }
      return null;
    }
    return null;
  }

  static Map<String, Object?> _parseStringMap(
    Object? rawValue,
    String path,
    _Context ctx, {
    required int maxEntries,
    required RegExp keyPattern,
    required int maxValueLength,
  }) {
    final result = <String, Object?>{};
    if (rawValue == null) return result;
    if (rawValue is! Map) {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        path,
        '"$path" must be an object; field dropped',
      );
      return result;
    }
    var truncated = false;
    for (final entry in rawValue.entries) {
      final key = entry.key;
      if (key is! String || !keyPattern.hasMatch(key)) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          '$path.$key',
          'Invalid key in "$path"; entry dropped',
        );
        continue;
      }
      if (result.length >= maxEntries) {
        if (!truncated) {
          ctx.warn(
            NotificationManagerWarningCodes.tooManyEntries,
            path,
            '"$path" has more than $maxEntries entries; extra entries dropped',
          );
          truncated = true;
        }
        continue;
      }
      final entryPath = '$path.$key';
      final coerced = _coerceScalar(entry.value, entryPath, ctx);
      if (coerced == null) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          entryPath,
          'Value must be a string, number, boolean or null; entry dropped',
        );
        continue;
      }
      if (coerced.length > maxValueLength) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          entryPath,
          'Value is longer than $maxValueLength characters; entry dropped',
        );
        continue;
      }
      result[key] = coerced;
    }
    return result;
  }

  static Map<String, Object?>? _parseNavigation(
    Object? rawValue,
    String path,
    _Context ctx,
    NotificationManagerProtocolOptions options,
  ) {
    if (rawValue == null) return null;
    if (rawValue is! Map) {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        path,
        '"$path" must be an object; field dropped',
      );
      return null;
    }
    final out = <String, Object?>{};

    final route = rawValue['route'];
    if (route != null) {
      if (route is String && NotifyLinkPolicy.isSafeRoute(route)) {
        out['route'] = route;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          '$path.route',
          'route is invalid or unsafe; field dropped',
        );
      }
    }

    final params = _parseStringMap(
      rawValue['params'],
      '$path.params',
      ctx,
      maxEntries: NotificationManagerPayloadLimits.maxParamEntries,
      keyPattern: _dataKey,
      maxValueLength: NotificationManagerPayloadLimits.maxParamValueLength,
    );
    out['params'] = params;

    final deepLink = rawValue['deep_link'];
    if (deepLink != null) {
      if (deepLink is String &&
          NotifyLinkPolicy.isAllowedDeepLink(
            deepLink,
            allowInsecureUrls: options.allowInsecureUrls,
            allowedLinkSchemes: options.allowedLinkSchemes,
          )) {
        out['deep_link'] = deepLink;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          '$path.deep_link',
          'deep_link is not allowed by the current link policy; field dropped',
        );
      }
    }

    for (final key in rawValue.keys) {
      if (key is String && !_knownNavigation.contains(key)) {
        ctx.warn(
          NotificationManagerWarningCodes.unknownField,
          '$path.$key',
          'Unknown field "$path.$key" ignored',
        );
      }
    }

    if (!out.containsKey('route') && !out.containsKey('deep_link')) {
      if (!rawValue.containsKey('route') &&
          !rawValue.containsKey('deep_link')) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          path,
          'navigation has neither a valid route nor deep_link; field dropped',
        );
      }
      return null;
    }
    return out;
  }

  static List<Map<String, Object?>> _parseActions(
    Object? rawValue,
    _Context ctx,
    NotificationManagerProtocolOptions options,
  ) {
    final result = <Map<String, Object?>>[];
    if (rawValue == null) return result;
    if (rawValue is! List) {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        'actions',
        'actions must be a list; field dropped',
      );
      return result;
    }
    final seenIds = <String>{};
    var truncated = false;
    for (var i = 0; i < rawValue.length; i++) {
      final item = rawValue[i];
      final path = 'actions[$i]';
      if (result.length >= NotificationManagerPayloadLimits.maxActions) {
        if (!truncated) {
          ctx.warn(
            NotificationManagerWarningCodes.actionsTruncated,
            'actions',
            'At most ${NotificationManagerPayloadLimits.maxActions} actions are supported; extra actions dropped',
          );
          truncated = true;
        }
        continue;
      }
      if (item is! Map) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          path,
          'Action must be an object; dropped',
        );
        continue;
      }
      final id = item['id'];
      final title = item['title'];
      if (id is! String ||
          id.isEmpty ||
          id.length > NotificationManagerPayloadLimits.maxActionIdLength ||
          !NotificationManagerPatterns.id.hasMatch(id)) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          path,
          'Action id is missing or invalid; action dropped',
        );
        continue;
      }
      if (title is! String ||
          title.trim().isEmpty ||
          title.length >
              NotificationManagerPayloadLimits.maxActionTitleLength) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          path,
          'Action title is missing or invalid; action dropped',
        );
        continue;
      }
      if (seenIds.contains(id)) {
        ctx.warn(
          NotificationManagerWarningCodes.droppedDuplicateAction,
          '$path.id',
          'Duplicate action id "$id"; action dropped',
        );
        continue;
      }
      final destructive = item['destructive'];
      final action = <String, Object?>{
        'id': id,
        'title': title,
        'destructive': destructive is bool ? destructive : false,
      };
      final navigation = _parseNavigation(
        item['navigation'],
        '$path.navigation',
        ctx,
        options,
      );
      if (navigation != null) action['navigation'] = navigation;
      for (final key in item.keys) {
        if (key is String && !_knownAction.contains(key)) {
          ctx.warn(
            NotificationManagerWarningCodes.unknownField,
            '$path.$key',
            'Unknown field "$path.$key" ignored',
          );
        }
      }
      seenIds.add(id);
      result.add(action);
    }
    return result;
  }

  static Map<String, Object?>? _parseInApp(Object? rawValue, _Context ctx) {
    if (rawValue == null) return null;
    if (rawValue is! Map) {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        'in_app',
        'in_app must be an object; field dropped',
      );
      return null;
    }
    final out = <String, Object?>{};
    final enabled = rawValue['enabled'];
    if (enabled != null) {
      if (enabled is bool) {
        out['enabled'] = enabled;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'in_app.enabled',
          'Must be a boolean; field dropped',
        );
      }
    }
    final position = rawValue['position'];
    if (position != null) {
      if (position is String &&
          NotificationManagerInAppPosition.all.contains(position)) {
        out['position'] = position;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'in_app.position',
          'Must be "top" or "bottom"; field dropped',
        );
      }
    }
    final duration = rawValue['duration_ms'];
    if (duration != null) {
      final n = _asInt(duration);
      if (n != null &&
          n >= 0 &&
          n <= NotificationManagerPayloadLimits.maxInAppDurationMs) {
        out['duration_ms'] = n;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'in_app.duration_ms',
          'Must be an integer between 0 and ${NotificationManagerPayloadLimits.maxInAppDurationMs}; field dropped',
        );
      }
    }
    final dismissible = rawValue['dismissible'];
    if (dismissible != null) {
      if (dismissible is bool) {
        out['dismissible'] = dismissible;
      } else {
        ctx.warn(
          NotificationManagerWarningCodes.droppedInvalidField,
          'in_app.dismissible',
          'Must be a boolean; field dropped',
        );
      }
    }
    for (final key in rawValue.keys) {
      if (key is String && !_knownInApp.contains(key)) {
        ctx.warn(
          NotificationManagerWarningCodes.unknownField,
          'in_app.$key',
          'Unknown field "in_app.$key" ignored',
        );
      }
    }
    return out.isEmpty ? null : out;
  }
}

class _ParsedString {
  const _ParsedString(this.value);
  final String value;
}

class _Context {
  final List<NotificationManagerIssue> errors = [];
  final List<NotificationManagerIssue> warnings = [];
  final Set<String> _seenWarnings = {};

  void error(String code, String path, String message) {
    errors.add(
      NotificationManagerIssue(code: code, path: path, message: message),
    );
  }

  void warn(String code, String path, String message) {
    if (_seenWarnings.add('$code|$path')) {
      warnings.add(
        NotificationManagerIssue(code: code, path: path, message: message),
      );
    }
  }

  NotifyParseResult result() => NotifyParseResult(
    errors: List.unmodifiable(errors),
    warnings: List.unmodifiable(warnings),
  );
}
