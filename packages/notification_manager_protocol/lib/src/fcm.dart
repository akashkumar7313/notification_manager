import 'dart:convert';

import 'constants.dart';
import 'navigation.dart';
import 'parser.dart';
import 'payload.dart';
import 'validation.dart';

/// Converts between Firebase Cloud Messaging messages and NotificationManager payloads.
///
/// Server-side mapping (see `docs/payload-schema.md`):
/// * `data.notification_manager_payload` carries the compact JSON payload and is the source
///   of truth inside the app.
/// * `notification` + `android.notification` + `apns.payload.aps` let FCM/APNs
///   display the notification while the app is backgrounded or terminated.
class NotifyFcmCodec {
  const NotifyFcmCodec._();

  /// Builds a payload from an incoming FCM message map.
  ///
  /// Accepts maps shaped like Flutter's `RemoteMessage.toMap()` or React Native
  /// Firebase's `RemoteMessage` (`data`, `notification`, `messageId`,
  /// `sentTime` in epoch milliseconds). When `data.notification_manager_payload` exists it is
  /// parsed directly; otherwise a payload is derived from the notification
  /// fields and `data` with a `payload_derived_from_fcm` warning.
  static NotifyParseResult payloadFromFcm(
    Map<Object?, Object?> remote, {
    NotificationManagerProtocolOptions options =
        const NotificationManagerProtocolOptions(),
    DateTime? now,
    bool checkExpiry = false,
  }) {
    final dataRaw = remote['data'];
    final data = dataRaw is Map ? dataRaw : const <Object?, Object?>{};
    final embedded = data[NotificationManagerFcmKeys.payload];
    if (embedded != null) {
      return NotifyPayloadParser.parse(
        embedded,
        options: options,
        now: now,
        checkExpiry: checkExpiry,
      );
    }

    final notification = remote['notification'];
    final Map<Object?, Object?> notif = notification is Map
        ? notification
        : const {};

    String? firstString(Iterable<Object?> values) {
      for (final v in values) {
        if (v is String && v.trim().isNotEmpty) return v;
      }
      return null;
    }

    String? nestedString(Object? mapValue, String field) {
      if (mapValue is! Map) return null;
      final child = mapValue[field];
      return child is String ? child : null;
    }

    final id = firstString([
      data[NotificationManagerFcmKeys.id],
      data['id'],
      remote['messageId'],
    ]);
    final type =
        firstString([data[NotificationManagerFcmKeys.type], data['type']]) ??
        NotificationManagerTypes.system;
    final title = firstString([notif['title'], data['title']]);
    final body = firstString([notif['body'], data['body']]);
    final image = firstString([
      nestedString(notif['android'], 'imageUrl'),
      nestedString(notif['apple'], 'imageUrl'),
      nestedString(notif['ios'], 'imageUrl'),
      notif['imageUrl'],
      data['image'],
    ]);

    final route = firstString([
      data['route'],
      data['notification_manager_route'],
    ]);
    final deepLink = firstString([
      data['deep_link'],
      data['notification_manager_deep_link'],
    ]);

    final derivedData = <String, Object?>{};
    for (final entry in data.entries) {
      final key = entry.key;
      if (key is String && key != NotificationManagerFcmKeys.payload) {
        derivedData[key] = entry.value;
      }
    }

    final raw = <String, Object?>{
      'schema_version': notificationManagerSchemaVersion,
      'id': ?id,
      'type': type,
      'title': ?title,
      'body': ?body,
      'image': ?image,
      if (route != null || deepLink != null)
        'navigation': <String, Object?>{
          'route': ?route,
          'deep_link': ?deepLink,
        },
    };
    raw['data'] = derivedData;

    final sentTime = remote['sentTime'];
    if (sentTime is int && sentTime > 0) {
      raw['created_at'] = formatUtcIso8601(
        DateTime.fromMillisecondsSinceEpoch(sentTime, isUtc: true),
      );
    } else if (sentTime is String && sentTime.isNotEmpty) {
      raw['created_at'] = sentTime;
    }

    final result = NotifyPayloadParser.parse(
      raw,
      options: options,
      now: now,
      checkExpiry: checkExpiry,
    );
    final warnings = [
      ...result.warnings,
      const NotificationManagerIssue(
        code: NotificationManagerWarningCodes.payloadDerivedFromFcm,
        path: r'$',
        message:
            'data.notification_manager_payload was absent; payload derived from FCM fields',
      ),
    ];
    return NotifyParseResult(
      payload: result.payload,
      errors: result.errors,
      warnings: warnings,
    );
  }

  /// Converts a normalised payload into an FCM HTTP v1 `message` object
  /// (without `token` unless [token] is provided).
  ///
  /// [iosCategory] is forwarded to `aps.category` only when the caller supplies
  /// it; dynamic action buttons on OS-displayed notifications require a
  /// category that the app registered in advance.
  static Map<String, Object?> toFcmMessage(
    NotifyPayload payload, {
    String? token,
    String? channelId,
    String? iosCategory,
    String? androidIcon,
  }) {
    final compactPayload = jsonEncode(payload.toMap());
    final image = payload.image;
    final androidNotification = <String, Object?>{
      'channel_id':
          channelId ?? payload.channel ?? notificationManagerDefaultChannelId,
      'tag': payload.tag ?? payload.id,
      'image': ?image,
      'icon': ?androidIcon,
      'notification_count': ?payload.badge,
    };
    final aps = <String, Object?>{
      'alert': {'title': payload.title, 'body': payload.body},
      'badge': ?payload.badge,
      if (payload.sound != NotificationManagerSound.none)
        'sound': payload.sound,
      'thread-id': ?payload.group,
      'category': ?iosCategory,
      if (image != null) 'mutable-content': 1,
    };
    final apns = <String, Object?>{
      'headers': {'apns-priority': '10', 'apns-push-type': 'alert'},
      'payload': {'aps': aps},
      if (image != null) 'fcm_options': {'image': image},
    };
    return <String, Object?>{
      'token': ?token,
      'notification': {'title': payload.title, 'body': payload.body},
      'data': {
        NotificationManagerFcmKeys.payload: compactPayload,
        NotificationManagerFcmKeys.id: payload.id,
        NotificationManagerFcmKeys.type: payload.type,
      },
      'android': {
        'priority': payload.priority == NotificationManagerPriority.high
            ? 'HIGH'
            : 'NORMAL',
        'notification': androidNotification,
      },
      'apns': apns,
    };
  }

  /// Whether [value] is a deep link accepted under [options]. Convenience
  /// re-export so SDK navigation code and payload validation agree.
  static bool isAllowedDeepLink(
    String value, {
    bool allowInsecureUrls = false,
    List<String> allowedLinkSchemes = const [],
  }) {
    return NotifyLinkPolicy.isAllowedDeepLink(
      value,
      allowInsecureUrls: allowInsecureUrls,
      allowedLinkSchemes: allowedLinkSchemes,
    );
  }
}
