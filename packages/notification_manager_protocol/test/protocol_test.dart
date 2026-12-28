import 'dart:convert';
import 'dart:io';

import 'package:notification_manager_protocol/notification_manager_protocol.dart';
import 'package:test/test.dart';

Map<String, Object?> _readJson(String path) =>
    Map<String, Object?>.from(jsonDecode(File(path).readAsStringSync()) as Map);

List<File> _fixtureFiles(String dir) {
  final files =
      Directory(dir)
          .listSync()
          .whereType<File>()
          .where((f) => f.path.endsWith('.json'))
          .toList()
        ..sort((a, b) => a.path.compareTo(b.path));
  return files;
}

NotificationManagerProtocolOptions _options(Map<String, Object?> fixture) {
  final raw = fixture['options'];
  if (raw is! Map) return const NotificationManagerProtocolOptions();
  return NotificationManagerProtocolOptions(
    allowInsecureUrls: raw['allowInsecureUrls'] == true,
    allowedLinkSchemes: raw['allowedLinkSchemes'] is List
        ? (raw['allowedLinkSchemes'] as List).cast<String>()
        : const [],
  );
}

List<String> _issueKeys(List<NotificationManagerIssue> issues) =>
    issues.map((i) => '${i.code}@${i.path}').toList();

void main() {
  group('payload fixtures (shared with TypeScript and native engines)', () {
    for (final file in _fixtureFiles('fixtures/payloads')) {
      final fixture = _readJson(file.path);
      test('${fixture['name']}', () {
        final options = _options(fixture);
        final now = fixture['now'] is String
            ? DateTime.parse(fixture['now'] as String)
            : null;
        final checkExpiry = fixture['checkExpiry'] == true;
        final expectMap = Map<String, Object?>.from(fixture['expect'] as Map);

        for (final input in <Object?>[
          fixture['input'],
          jsonEncode(fixture['input']),
        ]) {
          final result = NotifyPayloadParser.parse(
            input,
            options: options,
            now: now,
            checkExpiry: checkExpiry,
          );
          expect(result.isValid, expectMap['valid'], reason: file.path);
          expect(
            _issueKeys(result.errors),
            expectMap['errors'],
            reason: '${file.path} errors',
          );
          expect(
            _issueKeys(result.warnings),
            expectMap['warnings'],
            reason: '${file.path} warnings',
          );

          if (expectMap['valid'] == true) {
            final normalized = Map<String, Object?>.from(
              expectMap['normalized'] as Map,
            );
            expect(result.payload, isNotNull);
            expect(
              result.payload!.toMap(),
              normalized,
              reason: '${file.path} normalized',
            );

            // Round-trip through JSON must be stable.
            final reparsed = NotifyPayload.fromNormalizedMap(
              Map<String, Object?>.from(
                jsonDecode(jsonEncode(result.payload!.toMap())) as Map,
              ),
            );
            expect(
              reparsed.toMap(),
              normalized,
              reason: '${file.path} round-trip',
            );
          } else {
            expect(result.payload, isNull);
          }
        }
      });
    }
  });

  group('FCM inbound fixtures', () {
    for (final file in _fixtureFiles('fixtures/fcm')) {
      final fixture = _readJson(file.path);
      test('${fixture['name']}', () {
        final remote = Map<Object?, Object?>.from(fixture['remote'] as Map);
        final expectMap = Map<String, Object?>.from(fixture['expect'] as Map);
        final result = NotifyFcmCodec.payloadFromFcm(remote);
        expect(result.isValid, expectMap['valid']);
        expect(_issueKeys(result.errors), expectMap['errors']);
        expect(_issueKeys(result.warnings), expectMap['warnings']);
        if (expectMap['valid'] == true) {
          expect(
            result.payload!.toMap(),
            Map<String, Object?>.from(expectMap['normalized'] as Map),
          );
        }
      });
    }
  });

  group('parser edge cases', () {
    test('invalid JSON string yields invalid_json', () {
      final result = NotifyPayloadParser.parse('{"id": ');
      expect(result.isValid, isFalse);
      expect(_issueKeys(result.errors), ['invalid_json@\$']);
    });

    test('non-string schema_version is invalid_type', () {
      final result = NotifyPayloadParser.parse({
        'schema_version': 1.0,
        'id': 'a',
        'type': 'system',
        'title': 't',
        'body': 'b',
      });
      expect(_issueKeys(result.errors), ['invalid_type@schema_version']);
    });

    test('expiry is ignored when checkExpiry is false', () {
      final fixture = _readJson('fixtures/payloads/expired.json');
      final result = NotifyPayloadParser.parse(
        fixture['input'],
        now: DateTime.parse('2030-01-01T00:00:00Z'),
        checkExpiry: false,
      );
      expect(result.isValid, isTrue);
      expect(
        result.payload!.isExpired(DateTime.parse('2026-01-01T00:01:01Z')),
        isTrue,
      );
      expect(
        result.payload!.isExpired(DateTime.parse('2026-01-01T00:00:59Z')),
        isFalse,
      );
    });

    test('null optional fields are treated as absent without warnings', () {
      final result = NotifyPayloadParser.parse({
        'schema_version': '1.0',
        'id': 'n1',
        'type': 'system',
        'title': 'Title',
        'body': 'Body',
        'image': null,
        'actions': null,
        'in_app': null,
      });
      expect(result.isValid, isTrue);
      expect(result.warnings, isEmpty);
      expect(result.payload!.toMap().containsKey('image'), isFalse);
    });

    test('non-list actions and non-map data are dropped with warnings', () {
      final result = NotifyPayloadParser.parse({
        'schema_version': '1.0',
        'id': 'n2',
        'type': 'system',
        'title': 'Title',
        'body': 'Body',
        'actions': 'nope',
        'data': ['a', 'b'],
      });
      expect(result.isValid, isTrue);
      expect(_issueKeys(result.warnings), [
        'dropped_invalid_field@data',
        'dropped_invalid_field@actions',
      ]);
      expect(result.payload!.actions, isEmpty);
      expect(result.payload!.data, isEmpty);
    });

    test('too many data entries are truncated once', () {
      final data = <String, Object?>{for (var i = 0; i < 55; i++) 'k$i': 'v$i'};
      final result = NotifyPayloadParser.parse({
        'schema_version': '1.0',
        'id': 'n3',
        'type': 'system',
        'title': 'Title',
        'body': 'Body',
        'data': data,
      });
      expect(result.isValid, isTrue);
      expect(
        result.payload!.data.length,
        NotificationManagerPayloadLimits.maxDataEntries,
      );
      expect(_issueKeys(result.warnings), ['too_many_entries@data']);
    });

    test('action navigation uses action-specific target', () {
      final fixture = _readJson('fixtures/payloads/chat_actions.json');
      final result = NotifyPayloadParser.parse(fixture['input']);
      final reply = result.payload!.actions.first;
      expect(reply.navigation!.route, 'chat_reply');
      expect(reply.navigation!.params, {'chat_id': '42'});
      expect(result.payload!.effectiveStyle, 'chat');
    });

    test('effectiveStyle derives from type when style is not set', () {
      NotifyPayload parse(String type, {String? style}) =>
          NotifyPayloadParser.parse({
            'schema_version': '1.0',
            'id': 's1',
            'type': type,
            'title': 'T',
            'body': 'B',
            'style': ?style,
          }).payload!;
      expect(parse('order').effectiveStyle, 'order');
      expect(parse('chat').effectiveStyle, 'chat');
      expect(parse('promo').effectiveStyle, 'promo');
      expect(parse('system').effectiveStyle, 'material');
      expect(parse('inventory_alert').effectiveStyle, 'card');
      expect(parse('order', style: 'minimal').effectiveStyle, 'minimal');
      expect(parse('order', style: 'none').effectiveStyle, 'none');
    });
  });

  group('FCM outbound mapping', () {
    NotifyPayload orderPayload({Map<String, Object?> overrides = const {}}) {
      final result = NotifyPayloadParser.parse({
        'schema_version': '1.0',
        'id': 'order_1',
        'type': 'order',
        'title': 'Order Confirmed',
        'body': 'Your order is confirmed',
        'image': 'https://example.com/image.jpg',
        'navigation': {
          'route': 'order_details',
          'params': {'order_id': '123'},
        },
        'data': {'order_id': '123'},
        'actions': [
          {'id': 'view_order', 'title': 'View Order'},
        ],
        'badge': 2,
        'group': 'orders',
        'tag': 'order_123',
        ...overrides,
      });
      expect(result.isValid, isTrue);
      return result.payload!;
    }

    test('produces notification, data, android and apns sections', () {
      final payload = orderPayload(overrides: {'priority': 'high'});
      final message = NotifyFcmCodec.toFcmMessage(
        payload,
        token: 'device-token',
        iosCategory: 'ORDER_ACTIONS',
      );

      expect(message['token'], 'device-token');
      expect(message['notification'], {
        'title': 'Order Confirmed',
        'body': 'Your order is confirmed',
      });

      final data = message['data']! as Map<String, Object?>;
      expect(data['notification_manager_id'], 'order_1');
      expect(data['notification_manager_type'], 'order');
      final decoded =
          jsonDecode(data['notification_manager_payload']! as String)
              as Map<String, Object?>;
      expect(decoded, payload.toMap());
      // The embedded JSON must parse back to an identical payload.
      final reparsed = NotifyPayloadParser.parse(
        data['notification_manager_payload'],
      );
      expect(reparsed.isValid, isTrue);
      expect(reparsed.payload!.toMap(), payload.toMap());

      final android = message['android']! as Map<String, Object?>;
      expect(android['priority'], 'HIGH');
      expect(android['notification'], {
        'channel_id': 'notification_manager_default',
        'tag': 'order_123',
        'image': 'https://example.com/image.jpg',
        'notification_count': 2,
      });

      final apns = message['apns']! as Map<String, Object?>;
      expect(apns['headers'], {
        'apns-priority': '10',
        'apns-push-type': 'alert',
      });
      expect(apns['payload'], {
        'aps': {
          'alert': {
            'title': 'Order Confirmed',
            'body': 'Your order is confirmed',
          },
          'badge': 2,
          'sound': 'default',
          'thread-id': 'orders',
          'category': 'ORDER_ACTIONS',
          'mutable-content': 1,
        },
      });
      expect(apns['fcm_options'], {'image': 'https://example.com/image.jpg'});
    });

    test('channel, icon and priority options are applied', () {
      final payload = orderPayload(
        overrides: {'priority': 'low', 'channel': 'orders'},
      );
      final message = NotifyFcmCodec.toFcmMessage(
        payload,
        channelId: 'override_channel',
        androidIcon: 'ic_stat_notify',
      );
      final android = message['android']! as Map<String, Object?>;
      expect(android['priority'], 'NORMAL');
      expect(
        (android['notification']! as Map)['channel_id'],
        'override_channel',
      );
      expect((android['notification']! as Map)['icon'], 'ic_stat_notify');
    });

    test(
      'silent / imageless payloads omit sound, mutable-content and fcm_options',
      () {
        final result = NotifyPayloadParser.parse({
          'schema_version': '1.0',
          'id': 'silent_1',
          'type': 'system',
          'title': 'Sync complete',
          'body': 'All caught up',
          'sound': 'none',
          'tag': 'sync',
        });
        final message = NotifyFcmCodec.toFcmMessage(result.payload!);
        expect(message.containsKey('token'), isFalse);
        final apns = message['apns']! as Map<String, Object?>;
        expect(apns.containsKey('fcm_options'), isFalse);
        final aps = (apns['payload']! as Map)['aps']! as Map<String, Object?>;
        expect(aps.containsKey('sound'), isFalse);
        expect(aps.containsKey('mutable-content'), isFalse);
        expect(aps.containsKey('category'), isFalse);
        final android = message['android']! as Map<String, Object?>;
        expect((android['notification']! as Map)['tag'], 'sync');
        expect((android['notification']! as Map).containsKey('image'), isFalse);
      },
    );
  });

  group('events', () {
    test('every event name has a declared reliability', () {
      for (final name in NotificationManagerEventNames.all) {
        expect(
          NotificationManagerEventReliability.of(name),
          isNotEmpty,
          reason: name,
        );
      }
      expect(
        NotificationManagerEventReliability.of(
          NotificationManagerEventNames.notificationRead,
        ),
        'on_device',
      );
      expect(
        NotificationManagerEventReliability.of(
          NotificationManagerEventNames.notificationClicked,
        ),
        'os_dependent',
      );
      expect(
        NotificationManagerEventReliability.of('unknown_event'),
        'on_device',
      );
    });

    test('event envelope round-trips with UTC timestamp', () {
      final event = NotificationManagerEvent.create(
        name: NotificationManagerEventNames.notificationClicked,
        notificationId: 'order_1',
        attributes: {'action_id': 'view_order', 'cold_start': true},
        source: 'native',
        timestamp: DateTime.parse('2026-12-28T10:00:00+05:30'),
      );
      final map = event.toMap();
      expect(map['timestamp'], '2026-12-28T04:30:00.000Z');
      expect(map['notification_id'], 'order_1');
      final again = NotificationManagerEvent.fromMap(
        Map<String, Object?>.from(jsonDecode(jsonEncode(map)) as Map),
      );
      expect(again.toMap(), map);
    });

    test('created events have unique ids', () {
      final ids = {
        for (var i = 0; i < 100; i++)
          NotificationManagerEvent.create(
            name: NotificationManagerEventNames.notificationRead,
          ).id,
      };
      expect(ids.length, 100);
    });
  });

  group('inbox item', () {
    test('round-trips through JSON', () {
      final payload = NotifyPayloadParser.parse(
        _readJson('fixtures/payloads/order.json')['input'],
      ).payload!;
      final item = NotifyInboxItem(
        payload: payload,
        receivedAt: DateTime.parse('2026-12-28T04:30:00Z'),
        source: NotificationManagerInboxSource.fcm,
      );
      final map = item.toMap();
      expect(map['id'], 'notification_001');
      final again = NotifyInboxItem.fromMap(
        Map<String, Object?>.from(jsonDecode(jsonEncode(map)) as Map),
      );
      expect(again.toMap(), map);
      expect(again.copyWith(read: true).read, isTrue);
      expect(again.read, isFalse);
    });

    test('missing payload throws FormatException', () {
      expect(() => NotifyInboxItem.fromMap({'id': 'x'}), throwsFormatException);
    });
  });
}
