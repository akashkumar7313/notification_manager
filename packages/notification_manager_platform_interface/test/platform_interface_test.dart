import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart';

class _FakePlatform extends NotificationManagerPlatform {
  final List<String> calls = <String>[];
  Map<String, Object?>? lastConfig;

  @override
  Future<void> initialize(Map<String, Object?> config) async {
    calls.add('initialize');
    lastConfig = config;
  }

  @override
  Future<NotificationManagerPermissionStatus> requestPermission() async =>
      NotificationManagerPermissionStatus.granted;

  @override
  Future<NotificationManagerPermissionStatus> getPermissionStatus() async =>
      NotificationManagerPermissionStatus.denied;

  @override
  Future<void> openNotificationSettings() async {}

  @override
  Future<NotificationManagerShowResult> showLocalNotification(
    Map<String, Object?> request,
  ) async => const NotificationManagerShowResult(
    displayed: true,
    notificationId: 'n1',
  );

  @override
  Future<void> scheduleLocalNotification(Map<String, Object?> request) async {}

  @override
  Future<void> cancelLocalNotification(String id) async {}

  @override
  Future<void> cancelAllLocalNotifications() async {}

  @override
  Future<List<Map<String, Object?>>> getPendingLocalNotifications() async =>
      const [];

  @override
  Future<void> createNotificationChannel(
    NotificationManagerNotificationChannel channel,
  ) async {}

  @override
  Future<void> deleteNotificationChannel(String id) async {}

  @override
  Future<List<NotificationManagerNotificationChannel>>
  getNotificationChannels() async => const [];

  @override
  Future<void> setBadgeCount(int count) async {}

  @override
  Future<int> getBadgeCount() async => 0;

  @override
  Future<Map<String, Object?>?> getInitialNotification() async => null;

  @override
  Future<NotificationManagerAudioNativeState> audioPlay(
    Map<String, Object?> request,
  ) async => const NotificationManagerAudioNativeState(
    status: NotificationManagerAudioStatus.playing,
    audioId: 'a',
  );

  @override
  Future<NotificationManagerAudioNativeState> audioPause() async =>
      const NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.paused,
      );

  @override
  Future<NotificationManagerAudioNativeState> audioResume() async =>
      const NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.playing,
      );

  @override
  Future<NotificationManagerAudioNativeState> audioStop() async =>
      const NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.stopped,
      );

  @override
  Future<NotificationManagerAudioNativeState> audioSeek(int positionMs) async =>
      NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.playing,
        positionMs: positionMs,
      );

  @override
  Future<NotificationManagerAudioNativeState> audioGetState() async =>
      const NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.idle,
      );

  @override
  Stream<Map<String, Object?>> get events =>
      const Stream<Map<String, Object?>>.empty();
}

/// Uses `implements` on purpose: such classes bypass the platform token and
/// must be rejected by [NotificationManagerPlatform.instance]'s setter.
class _OtherPlatform implements NotificationManagerPlatform {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('types', () {
    test('permission status wire mapping', () {
      expect(
        NotificationManagerPermissionStatus.fromWire('granted'),
        NotificationManagerPermissionStatus.granted,
      );
      expect(
        NotificationManagerPermissionStatus.fromWire('provisional'),
        NotificationManagerPermissionStatus.provisional,
      );
      expect(
        NotificationManagerPermissionStatus.fromWire('not_determined'),
        NotificationManagerPermissionStatus.notDetermined,
      );
      expect(
        NotificationManagerPermissionStatus.fromWire('bogus'),
        NotificationManagerPermissionStatus.unknown,
      );
      expect(
        NotificationManagerPermissionStatus.fromWire(null),
        NotificationManagerPermissionStatus.unknown,
      );
      expect(NotificationManagerPermissionStatus.granted.isAuthorized, isTrue);
      expect(
        NotificationManagerPermissionStatus.provisional.isAuthorized,
        isTrue,
      );
      expect(NotificationManagerPermissionStatus.denied.isAuthorized, isFalse);
      expect(
        NotificationManagerPermissionStatus.notDetermined.isAuthorized,
        isFalse,
      );
    });

    test('channel survives a map round-trip', () {
      const channel = NotificationManagerNotificationChannel(
        id: 'orders',
        name: 'Order updates',
        description: 'Shipping and delivery',
        importance: NotificationManagerChannelImportance.high,
        sound: 'order_chime',
        vibration: false,
        lights: true,
        badge: false,
      );
      expect(
        NotificationManagerNotificationChannel.fromMap(channel.toMap()).toMap(),
        channel.toMap(),
      );
      expect(
        NotificationManagerNotificationChannel.fromMap(
          const <String, Object?>{},
        ).importance,
        NotificationManagerChannelImportance.normal,
      );
    });

    test('normalizePlatformValue deep-converts channel maps and lists', () {
      final normalized = normalizePlatformValue(<Object?, Object?>{
        'payload': <Object?, Object?>{
          'id': 'x',
          'data': <Object?, Object?>{'k': 1},
        },
        'list': <Object?>[
          <Object?, Object?>{'a': true},
          'text',
          3,
        ],
      });
      expect(normalized, <String, Object?>{
        'payload': <String, Object?>{
          'id': 'x',
          'data': <String, Object?>{'k': 1},
        },
        'list': <Object?>[
          <String, Object?>{'a': true},
          'text',
          3,
        ],
      });
      expect(asStringMap('nope'), isNull);
      expect(asMapList('nope'), isEmpty);
      expect(
        asMapList(<Object?>[
          <Object?, Object?>{'a': 1},
          'x',
        ]),
        <Map<String, Object?>>[
          <String, Object?>{'a': 1},
        ],
      );
    });

    test('audio native state round-trips with tolerant ints', () {
      const state = NotificationManagerAudioNativeState(
        status: NotificationManagerAudioStatus.playing,
        audioId: 'a1',
        url: 'https://example.com/a.mp3',
        title: 'T',
        artist: 'A',
        artworkUrl: 'https://example.com/a.jpg',
        positionMs: 1200,
        durationMs: 60000,
      );
      final again = NotificationManagerAudioNativeState.fromMap(
        Map<String, Object?>.from(state.toMap()),
      );
      expect(again.toMap(), state.toMap());
      final tolerant = NotificationManagerAudioNativeState.fromMap(
        <String, Object?>{
          'status': 'paused',
          'position_ms': 12.0,
          'duration_ms': 99,
        },
      );
      expect(tolerant.status, NotificationManagerAudioStatus.paused);
      expect(tolerant.positionMs, 12);
      expect(tolerant.durationMs, 99);
      expect(tolerant.isActive, isTrue);
      expect(
        NotificationManagerAudioNativeState.fromMap(
          const <String, Object?>{},
        ).status,
        NotificationManagerAudioStatus.idle,
      );
      expect(
        NotificationManagerAudioNativeState.fromMap(const <String, Object?>{
          'status': 'weird',
        }).status,
        NotificationManagerAudioStatus.idle,
      );
    });
  });

  group('method channel implementation', () {
    const codec = StandardMethodCodec();
    final log = <MethodCall>[];
    Map<String, Object?>? showResponse = <String, Object?>{
      'displayed': true,
      'deduped': false,
      'notification_id': 'n1',
    };
    MethodChannelNotificationManager? platform;

    setUp(() {
      log.clear();
      showResponse = <String, Object?>{
        'displayed': true,
        'deduped': false,
        'notification_id': 'n1',
      };
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(
        const MethodChannel(MethodChannelNotificationManager.methodChannelName),
        (MethodCall call) async {
          log.add(call);
          switch (call.method) {
            case 'requestPermission':
              return 'granted';
            case 'getPermissionStatus':
              return 'denied';
            case 'showLocalNotification':
              return showResponse;
            case 'getPendingLocalNotifications':
              return <Object?>[
                <Object?, Object?>{
                  'payload': <Object?, Object?>{'id': 'p1'},
                  'scheduled_at_ms': 1000,
                },
              ];
            case 'getNotificationChannels':
              return <Object?>[
                <Object?, Object?>{
                  'id': 'c1',
                  'name': 'C1',
                  'importance': 'high',
                },
              ];
            case 'getBadgeCount':
              return 7;
            case 'getInitialNotification':
              return <Object?, Object?>{
                'payload': <Object?, Object?>{'id': 'cold'},
                'from_local': true,
              };
            case 'audioPlay':
              return <Object?, Object?>{
                'status': 'playing',
                'audio_id': 'a1',
                'position_ms': 0,
                'duration_ms': 30000,
              };
            case 'audioSeek':
              return <Object?, Object?>{
                'status': 'playing',
                'position_ms': 5000,
                'duration_ms': 30000,
              };
            default:
              return null;
          }
        },
      );
      messenger.setMockMethodCallHandler(
        const MethodChannel(MethodChannelNotificationManager.eventChannelName),
        (MethodCall call) async {
          log.add(call);
          return null;
        },
      );
      platform = MethodChannelNotificationManager();
    });

    tearDown(() async {
      await platform?.dispose();
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(
        const MethodChannel(MethodChannelNotificationManager.methodChannelName),
        null,
      );
      messenger.setMockMethodCallHandler(
        const MethodChannel(MethodChannelNotificationManager.eventChannelName),
        null,
      );
    });

    Future<void> emitEvent(Map<String, Object?> event) async {
      final ByteData data = codec.encodeSuccessEnvelope(event);
      await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .handlePlatformMessage(
            MethodChannelNotificationManager.eventChannelName,
            data,
            (_) {},
          );
    }

    test(
      'initialize forwards config and subscribes to native events',
      () async {
        await platform!.initialize(<String, Object?>{
          'defaultChannelId': 'general',
        });
        final initCall = log.firstWhere((c) => c.method == 'initialize');
        expect(initCall.arguments, <String, Object?>{
          'defaultChannelId': 'general',
        });
        expect(log.any((c) => c.method == 'listen'), isTrue);
      },
    );

    test(
      'events emitted before a listener attaches are buffered and delivered in order',
      () async {
        await platform!.initialize(<String, Object?>{});
        await platform!
            .getPermissionStatus(); // ensures native subscription is live
        await emitEvent(<String, Object?>{
          'type': 'notification_dismissed',
          'notification_id': 'n1',
        });
        await emitEvent(<String, Object?>{
          'type': 'notification_tap',
          'notification_id': 'n2',
        });
        await Future<void>.delayed(Duration.zero);

        final received = <Map<String, Object?>>[];
        final sub = platform!.events.listen(received.add);
        await Future<void>.delayed(Duration.zero);
        expect(received.map((e) => e['notification_id']), <String>['n1', 'n2']);

        await emitEvent(<String, Object?>{
          'type': 'audio_state',
          'state': <String, Object?>{'status': 'playing'},
        });
        await Future<void>.delayed(Duration.zero);
        expect(received.length, 3);
        expect(received.last['type'], 'audio_state');
        await sub.cancel();
      },
    );

    test('non-map event payloads are ignored', () async {
      await platform!.initialize(<String, Object?>{});
      final received = <Map<String, Object?>>[];
      final sub = platform!.events.listen(received.add);
      await Future<void>.delayed(Duration.zero);
      final data = codec.encodeSuccessEnvelope('not a map');
      await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .handlePlatformMessage(
            MethodChannelNotificationManager.eventChannelName,
            data,
            (_) {},
          );
      await Future<void>.delayed(Duration.zero);
      expect(received, isEmpty);
      await sub.cancel();
    });

    test('permission and show methods decode native responses', () async {
      expect(
        await platform!.requestPermission(),
        NotificationManagerPermissionStatus.granted,
      );
      expect(
        await platform!.getPermissionStatus(),
        NotificationManagerPermissionStatus.denied,
      );

      final result = await platform!.showLocalNotification(<String, Object?>{
        'payload': <String, Object?>{'id': 'p1'},
      });
      expect(result.displayed, isTrue);
      expect(result.deduped, isFalse);
      expect(result.notificationId, 'n1');
      expect(log.last.arguments, <String, Object?>{
        'payload': <String, Object?>{'id': 'p1'},
      });

      showResponse = <String, Object?>{'displayed': false, 'deduped': true};
      final deduped = await platform!.showLocalNotification(
        <String, Object?>{},
      );
      expect(deduped.displayed, isFalse);
      expect(deduped.deduped, isTrue);
      expect(deduped.notificationId, isNull);

      showResponse = null;
      final invalid = await platform!.showLocalNotification(
        <String, Object?>{},
      );
      expect(invalid.displayed, isFalse);
      expect(invalid.error, 'invalid_native_response');
    });

    test('list, channel, badge and initial-notification decoding', () async {
      final pending = await platform!.getPendingLocalNotifications();
      expect(pending, hasLength(1));
      expect((pending.first['payload']! as Map<String, Object?>)['id'], 'p1');
      expect(pending.first['scheduled_at_ms'], 1000);

      final channels = await platform!.getNotificationChannels();
      expect(channels.single.id, 'c1');
      expect(
        channels.single.importance,
        NotificationManagerChannelImportance.high,
      );

      expect(await platform!.getBadgeCount(), 7);
      await platform!.setBadgeCount(3);
      expect(log.last.method, 'setBadgeCount');
      expect(log.last.arguments, <String, Object?>{'count': 3});

      final initial = await platform!.getInitialNotification();
      expect(initial, isNotNull);
      expect((initial!['payload']! as Map<String, Object?>)['id'], 'cold');
      expect(initial['from_local'], isTrue);
    });

    test('audio methods decode state maps', () async {
      final playing = await platform!.audioPlay(<String, Object?>{
        'id': 'a1',
        'url': 'https://example.com/a.mp3',
      });
      expect(playing.status, NotificationManagerAudioStatus.playing);
      expect(playing.audioId, 'a1');
      expect(playing.durationMs, 30000);

      final seek = await platform!.audioSeek(5000);
      expect(seek.positionMs, 5000);
      expect(log.last.arguments, <String, Object?>{'position_ms': 5000});

      final pause = await platform!.audioPause();
      expect(pause.status, NotificationManagerAudioStatus.idle);
    });
  });

  group('platform instance', () {
    test('only accepts NotificationManagerPlatform implementations', () {
      final original = NotificationManagerPlatform.instance;
      addTearDown(() => NotificationManagerPlatform.instance = original);
      final fake = _FakePlatform();
      NotificationManagerPlatform.instance = fake;
      expect(NotificationManagerPlatform.instance, same(fake));
      expect(
        () => NotificationManagerPlatform.instance = _OtherPlatform(),
        throwsAssertionError,
      );
    });

    test('fake platform contracts used by SDK tests are coherent', () async {
      final fake = _FakePlatform();
      await fake.initialize(<String, Object?>{'a': 1});
      expect(fake.calls, <String>['initialize']);
      expect(fake.lastConfig, <String, Object?>{'a': 1});
      expect(
        (await fake.showLocalNotification(const <String, Object?>{})).displayed,
        isTrue,
      );
      expect(
        (await fake.audioPlay(const <String, Object?>{})).status,
        NotificationManagerAudioStatus.playing,
      );
    });
  });
}
