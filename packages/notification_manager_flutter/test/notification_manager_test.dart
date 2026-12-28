import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:notification_manager_flutter/notification_manager_flutter.dart';

class _FakePlatform extends NotificationManagerPlatform {
  _FakePlatform({
    this.showResponse,
    List<Map<String, Object?>>? pending,
    List<NotificationManagerNotificationChannel>? channels,
    NotificationManagerPermissionStatus? permission,
    this.audioState = const NotificationManagerAudioNativeState(
      status: NotificationManagerAudioStatus.idle,
    ),
  }) : permission = permission ?? NotificationManagerPermissionStatus.granted {
    this.pending = pending ?? <Map<String, Object?>>[];
    this.channels = channels ?? <NotificationManagerNotificationChannel>[];
  }

  final List<String> calls = <String>[];
  Map<String, Object?>? lastConfig;
  NotificationManagerShowResult? showResponse;
  late List<Map<String, Object?>> pending;
  late List<NotificationManagerNotificationChannel> channels;
  Map<String, Object?>? initialNotification;
  NotificationManagerPermissionStatus permission;
  NotificationManagerAudioNativeState audioState;
  final List<Map<String, Object?>> emitted = <Map<String, Object?>>[];

  StreamController<Map<String, Object?>>? _eventController;

  @override
  Future<void> initialize(Map<String, Object?> config) async {
    calls.add('initialize');
    lastConfig = config;
  }

  @override
  Future<NotificationManagerPermissionStatus> requestPermission() async {
    calls.add('requestPermission');
    return permission;
  }

  @override
  Future<NotificationManagerPermissionStatus> getPermissionStatus() async =>
      permission;

  @override
  Future<void> openNotificationSettings() async {
    calls.add('openNotificationSettings');
  }

  @override
  Future<NotificationManagerShowResult> showLocalNotification(
    Map<String, Object?> request,
  ) async {
    calls.add('showLocalNotification');
    final response =
        showResponse ??
        const NotificationManagerShowResult(
          displayed: true,
          notificationId: 'n1',
        );
    if (response.error != null) {
      return NotificationManagerShowResult(
        displayed: false,
        error: response.error,
      );
    }
    return response;
  }

  @override
  Future<void> scheduleLocalNotification(Map<String, Object?> request) async {
    calls.add('scheduleLocalNotification');
  }

  @override
  Future<void> cancelLocalNotification(String id) async {
    calls.add('cancelLocalNotification:$id');
  }

  @override
  Future<void> cancelAllLocalNotifications() async {
    calls.add('cancelAllLocalNotifications');
  }

  @override
  Future<List<Map<String, Object?>>> getPendingLocalNotifications() async =>
      List<Map<String, Object?>>.of(pending);

  @override
  Future<void> createNotificationChannel(
    NotificationManagerNotificationChannel channel,
  ) async {
    calls.add('createNotificationChannel:${channel.id}');
    channels.add(channel);
  }

  @override
  Future<void> deleteNotificationChannel(String id) async {
    calls.add('deleteNotificationChannel:$id');
  }

  @override
  Future<List<NotificationManagerNotificationChannel>>
  getNotificationChannels() async =>
      List<NotificationManagerNotificationChannel>.of(channels);

  @override
  Future<void> setBadgeCount(int count) async {
    calls.add('setBadgeCount:$count');
  }

  @override
  Future<int> getBadgeCount() async => 0;

  @override
  Future<Map<String, Object?>?> getInitialNotification() async =>
      initialNotification;

  @override
  Future<NotificationManagerAudioNativeState> audioPlay(
    Map<String, Object?> request,
  ) => Future.value(audioState);

  @override
  Future<NotificationManagerAudioNativeState> audioPause() =>
      Future.value(audioState);

  @override
  Future<NotificationManagerAudioNativeState> audioResume() =>
      Future.value(audioState);

  @override
  Future<NotificationManagerAudioNativeState> audioStop() =>
      Future.value(audioState);

  @override
  Future<NotificationManagerAudioNativeState> audioSeek(int positionMs) =>
      Future.value(audioState.copyWith(positionMs: positionMs));

  @override
  Future<NotificationManagerAudioNativeState> audioGetState() =>
      Future.value(audioState);

  @override
  Stream<Map<String, Object?>> get events {
    _eventController ??= StreamController<Map<String, Object?>>.broadcast();
    return _eventController!.stream;
  }

  void emit(Map<String, Object?> event) {
    _eventController?.add(event);
    emitted.add(event);
  }

  Future<void> dispose() async {
    await _eventController?.close();
  }
}

extension on NotificationManagerAudioNativeState {
  NotificationManagerAudioNativeState copyWith({int? positionMs}) {
    return NotificationManagerAudioNativeState(
      status: status,
      audioId: audioId,
      url: url,
      title: title,
      artist: artist,
      artworkUrl: artworkUrl,
      positionMs: positionMs ?? this.positionMs,
      durationMs: durationMs,
    );
  }
}

class _FakeTransport implements NotificationManagerPushTransport {
  _FakeTransport({this.failInit = false}) : token = 'tok_abc123';

  final String? token;
  final bool failInit;
  int initializeCalls = 0;
  int getTokenCalls = 0;
  int requestPermissionCalls = 0;
  final List<Map<String, Object?>> foreground = <Map<String, Object?>>[];
  final List<Map<String, Object?>> opened = <Map<String, Object?>>[];
  final StreamController<String> _tokenController =
      StreamController<String>.broadcast();

  @override
  Future<void> initialize() async {
    initializeCalls++;
    if (failInit) {
      throw const NotificationManagerTransportException(
        'firebase_init',
        'app-not-initialized',
      );
    }
  }

  @override
  Future<String?> getToken() async {
    getTokenCalls++;
    return token;
  }

  @override
  Stream<String> get onTokenRefresh => _tokenController.stream;

  void emitToken(String token) => _tokenController.add(token);

  @override
  Stream<Map<String, Object?>> get onMessage =>
      const Stream<Map<String, Object?>>.empty();

  @override
  Stream<Map<String, Object?>> get onMessageOpenedApp =>
      const Stream<Map<String, Object?>>.empty();

  @override
  Future<Map<String, Object?>?> getInitialMessage() async => null;

  @override
  Future<NotificationManagerPermissionStatus> requestPermission() async {
    requestPermissionCalls++;
    return NotificationManagerPermissionStatus.granted;
  }

  @override
  Future<void> dispose() async {}
}

NotifyPayload _payload({
  String id = 'n1',
  String title = 'T',
  String body = 'B',
  String type = NotificationManagerTypes.system,
  String? image,
  String? route,
  String? deepLink,
  String? style,
  List<NotifyAction> actions = const [],
}) {
  return NotifyPayload(
    schemaVersion: notificationManagerSchemaVersion,
    id: id,
    type: type,
    title: title,
    body: body,
    data: const <String, String>{},
    actions: actions,
    category: type,
    priority: NotificationManagerPriority.normal,
    sound: NotificationManagerSound.defaultSound,
    vibration: true,
    image: image,
    style: style,
    navigation: route != null || deepLink != null
        ? NotifyNavigation(route: route, deepLink: deepLink)
        : null,
  );
}

void main() {
  group('NotificationManager.configure', () {
    test(
      'completes with native + push ready and emits sdk_initialized',
      () async {
        final platform = _FakePlatform();
        final transport = _FakeTransport();
        final notificationManager = NotificationManager(
          platform: platform,
          transport: transport,
        );

        final events = <NotificationManagerEvent>[];
        final sub = notificationManager.events.listen(events.add);

        await notificationManager.configure(
          const NotificationManagerConfig(firebaseEnabled: true),
        );

        expect(notificationManager.isConfigured, isTrue);
        expect(platform.lastConfig, isNotNull);
        expect(transport.initializeCalls, 1);
        expect(transport.getTokenCalls, 1);
        expect(notificationManager.deviceToken, 'tok_abc123');
        expect(notificationManager.pushAvailable, isTrue);

        // Stream delivery is asynchronous; recentEvents is synchronous and reliable.
        final init = notificationManager.recentEvents
            .where(
              (e) => e.name == NotificationManagerEventNames.sdkInitialized,
            )
            .single;
        expect(init.attributes['native'], isTrue);
        expect(init.attributes['push'], isTrue);

        await sub.cancel();
        await notificationManager.dispose();
      },
    );

    test(
      'does not fail when push transport init fails; local features still work',
      () async {
        final platform = _FakePlatform();
        final transport = _FakeTransport(failInit: true);
        final notificationManager = NotificationManager(
          platform: platform,
          transport: transport,
        );

        await notificationManager.configure(
          const NotificationManagerConfig(firebaseEnabled: true),
        );

        expect(notificationManager.pushAvailable, isFalse);
        // Stream delivery is asynchronous; recentEvents is synchronous and reliable.
        final errors = notificationManager.recentEvents.where(
          (e) =>
              e.name == NotificationManagerEventNames.notificationDeliveryError,
        );
        expect(errors, isNotEmpty);
        expect(errors.first.attributes['stage'], 'firebase_init');

        await notificationManager.dispose();
      },
    );

    test('throws when configured twice', () async {
      final notificationManager = NotificationManager(
        platform: _FakePlatform(),
      );
      await notificationManager.configure(const NotificationManagerConfig());
      expect(
        () => notificationManager.configure(const NotificationManagerConfig()),
        throwsA(isA<StateError>()),
      );
      await notificationManager.dispose();
    });

    test('config.get throws before configure', () {
      final notificationManager = NotificationManager();
      expect(() => notificationManager.config, throwsA(isA<StateError>()));
    });
  });

  group('permissions', () {
    test('requestPermission forwards to transport and emits granted', () async {
      final platform = _FakePlatform();
      final transport = _FakeTransport();
      final notificationManager = NotificationManager(
        platform: platform,
        transport: transport,
      );
      await notificationManager.configure(
        const NotificationManagerConfig(firebaseEnabled: true),
      );

      final status = await notificationManager.requestPermission();
      expect(status, NotificationManagerPermissionStatus.granted);
      expect(transport.requestPermissionCalls, 1);
      expect(
        notificationManager.permissionStatus,
        NotificationManagerPermissionStatus.granted,
      );

      await notificationManager.dispose();
    });
  });

  group('local notifications', () {
    test(
      'showLocalNotification displays, stores inbox, emits displayed',
      () async {
        final platform = _FakePlatform();
        final notificationManager = NotificationManager(platform: platform);
        await notificationManager.configure(const NotificationManagerConfig());

        final payload = _payload();
        final result = await notificationManager.showLocalNotification(payload);

        expect(result.displayed, isTrue);
        expect(result.notificationId, 'n1');
        expect(platform.calls, contains('showLocalNotification'));

        final inbox = notificationManager.inbox;
        expect(inbox.itemById('n1'), isNotNull);
        expect(inbox.itemById('n1')!.read, isFalse);

        final displayed = notificationManager.recentEvents.where(
          (e) => e.name == NotificationManagerEventNames.notificationDisplayed,
        );
        expect(displayed, hasLength(1));
        expect(displayed.first.attributes['source'], 'local');

        await notificationManager.dispose();
      },
    );

    test(
      'showLocalNotification respects dedup and reports suppressed',
      () async {
        final platform = _FakePlatform(
          showResponse: const NotificationManagerShowResult(
            displayed: false,
            deduped: true,
          ),
        );
        final notificationManager = NotificationManager(platform: platform);
        await notificationManager.configure(const NotificationManagerConfig());

        final payload = _payload();
        final result = await notificationManager.showLocalNotification(payload);

        expect(result.displayed, isFalse);
        expect(result.deduped, isTrue);
        expect(notificationManager.inbox.itemById('n1'), isNull);

        await notificationManager.dispose();
      },
    );

    test('scheduleLocalNotification accepts and lists pending', () async {
      final platform = _FakePlatform(
        pending: [
          <String, Object?>{
            'payload': _payload(id: 's1').toMap(),
            'scheduled_at_ms': 1700000000000,
          },
        ],
      );
      final notificationManager = NotificationManager(platform: platform);
      await notificationManager.configure(const NotificationManagerConfig());

      final when = DateTime.fromMillisecondsSinceEpoch(
        1700000000000,
        isUtc: true,
      );
      final ok = await notificationManager.scheduleLocalNotification(
        _payload(id: 's1'),
        when,
      );
      expect(ok, isTrue);
      expect(platform.calls, contains('scheduleLocalNotification'));

      final pending = await notificationManager.getPendingLocalNotifications();
      expect(pending, hasLength(1));
      expect(pending.first.payload.id, 's1');

      await notificationManager.dispose();
    });

    test(
      'cancelLocalNotification and cancelAllLocalNotifications work',
      () async {
        final platform = _FakePlatform();
        final notificationManager = NotificationManager(platform: platform);
        await notificationManager.configure(const NotificationManagerConfig());

        expect(await notificationManager.cancelLocalNotification('s1'), isTrue);
        expect(platform.calls, contains('cancelLocalNotification:s1'));

        expect(await notificationManager.cancelAllLocalNotifications(), isTrue);
        expect(platform.calls, contains('cancelAllLocalNotifications'));

        await notificationManager.dispose();
      },
    );

    test('create/get/delete notification channels', () async {
      final platform = _FakePlatform();
      final notificationManager = NotificationManager(platform: platform);
      await notificationManager.configure(const NotificationManagerConfig());

      const channel = NotificationManagerNotificationChannel(
        id: 'orders',
        name: 'Orders',
        importance: NotificationManagerChannelImportance.high,
      );
      expect(
        await notificationManager.createNotificationChannel(channel),
        isTrue,
      );
      expect(platform.calls, contains('createNotificationChannel:orders'));

      final got = await notificationManager.getNotificationChannels();
      expect(got, hasLength(1));
      expect(got.first.importance, NotificationManagerChannelImportance.high);

      expect(
        await notificationManager.deleteNotificationChannel('orders'),
        isTrue,
      );
      expect(platform.calls, contains('deleteNotificationChannel:orders'));

      await notificationManager.dispose();
    });

    test('badge count set/get', () async {
      final platform = _FakePlatform();
      final notificationManager = NotificationManager(platform: platform);
      await notificationManager.configure(const NotificationManagerConfig());

      expect(await notificationManager.setBadgeCount(5), isTrue);
      expect(platform.calls, contains('setBadgeCount:5'));
      expect(await notificationManager.getBadgeCount(), 0);

      await notificationManager.dispose();
    });
  });

  group('inbox', () {
    test(
      'addPayload, markRead, markUnread, markAllRead, remove, clear',
      () async {
        final notificationManager = NotificationManager(
          platform: _FakePlatform(),
        );
        await notificationManager.configure(const NotificationManagerConfig());

        final inbox = notificationManager.inbox;
        await inbox.addPayload(_payload(id: 'a'));
        await inbox.addPayload(_payload(id: 'b', title: 'Second'));
        expect(inbox.length, 2);
        expect(inbox.unreadCount, 2);

        expect(await inbox.markRead('a'), isTrue);
        expect(await inbox.markRead('a'), isFalse); // already read
        expect(inbox.unreadCount, 1);

        expect(await inbox.markUnread('a'), isTrue);
        expect(inbox.unreadCount, 2);

        expect(await inbox.markAllRead(), 2);
        expect(inbox.unreadCount, 0);

        expect(await inbox.remove('b'), isTrue);
        expect(inbox.length, 1);

        expect(await inbox.clear(), 1);
        expect(inbox.isEmpty, isTrue);

        await notificationManager.dispose();
      },
    );

    test('query pagination and category filter', () async {
      final notificationManager = NotificationManager(
        platform: _FakePlatform(),
      );
      await notificationManager.configure(const NotificationManagerConfig());

      final inbox = notificationManager.inbox;
      await inbox.addPayload(
        _payload(id: 'o1', type: NotificationManagerTypes.order),
      );
      await inbox.addPayload(
        _payload(id: 'o2', type: NotificationManagerTypes.order),
      );
      await inbox.addPayload(
        _payload(id: 'c1', type: NotificationManagerTypes.chat),
      );

      final orders = inbox.query(category: NotificationManagerTypes.order);
      expect(orders, hasLength(2));

      final page1 = inbox.query(pageSize: 2);
      expect(page1, hasLength(2));
      expect(inbox.pageCount(pageSize: 2), 2);

      await notificationManager.dispose();
    });
  });

  group('navigation', () {
    test(
      'dispatch routes through adapter and emits completed/failed',
      () async {
        final notificationManager = NotificationManager(
          platform: _FakePlatform(),
        );
        await notificationManager.configure(const NotificationManagerConfig());

        final adapter = _FakeAdapter(
          name: 'test',
          handledRoutes: const {'/home'},
        );
        notificationManager.navigation.addAdapter(adapter);

        await notificationManager.navigation.dispatch(
          const NotifyNavigation(route: '/home'),
          notificationId: 'n1',
        );

        expect(adapter.handled, isTrue);
        expect(adapter.lastTarget?.route, '/home');

        final completed = notificationManager.recentEvents.where(
          (e) => e.name == NotificationManagerEventNames.navigationCompleted,
        );
        expect(completed, hasLength(1));
        expect(completed.first.attributes['adapter'], 'test');

        await notificationManager.dispose();
      },
    );

    test(
      'dispatch falls back to fallbackRoute when no adapter handles',
      () async {
        final notificationManager = NotificationManager(
          platform: _FakePlatform(),
        );
        await notificationManager.configure(
          const NotificationManagerConfig(
            navigation: NotificationManagerNavigationConfig(
              fallbackRoute: '/fallback',
            ),
          ),
        );

        final adapter = _FakeAdapter(
          name: 'test',
          handledRoutes: const {'/fallback'},
        );
        notificationManager.navigation.addAdapter(adapter);

        await notificationManager.navigation.dispatch(
          const NotifyNavigation(route: '/unknown'),
          notificationId: 'n1',
        );

        expect(adapter.handled, isTrue);
        expect(adapter.lastTarget?.route, '/fallback');

        final completed = notificationManager.recentEvents.where(
          (e) => e.name == NotificationManagerEventNames.navigationCompleted,
        );
        expect(completed, hasLength(1));
        expect(completed.first.attributes['fallback'], isTrue);

        await notificationManager.dispose();
      },
    );

    test(
      'dispatch emits failed when no adapter handles and no fallback',
      () async {
        final notificationManager = NotificationManager(
          platform: _FakePlatform(),
        );
        await notificationManager.configure(const NotificationManagerConfig());

        final adapter = _FakeAdapter(name: 'test', handledRoutes: const {});
        notificationManager.navigation.addAdapter(adapter);

        await notificationManager.navigation.dispatch(
          const NotifyNavigation(route: '/unknown'),
        );

        final failed = notificationManager.recentEvents.where(
          (e) => e.name == NotificationManagerEventNames.navigationFailed,
        );
        expect(failed, hasLength(1));
        expect(failed.first.attributes['reason'], 'not_handled');

        await notificationManager.dispose();
      },
    );

    test('empty target emits failed with empty_target', () async {
      final notificationManager = NotificationManager(
        platform: _FakePlatform(),
      );
      await notificationManager.configure(const NotificationManagerConfig());

      await notificationManager.navigation.dispatch(const NotifyNavigation());

      final failed = notificationManager.recentEvents.where(
        (e) => e.name == NotificationManagerEventNames.navigationFailed,
      );
      expect(failed.first.attributes['reason'], 'empty_target');

      await notificationManager.dispose();
    });
  });

  group('in-app controller', () {
    testWidgets('detaching the host does not notify while the tree is locked', (
      WidgetTester tester,
    ) async {
      final controller = NotificationManagerInAppController(
        config: const NotificationManagerInAppConfig(),
        events: NotificationManagerEventBus(),
      );

      await tester.pumpWidget(
        MaterialApp(
          builder: (BuildContext context, Widget? child) =>
              NotificationManagerInAppHost(
                controller: controller,
                child: child ?? const SizedBox.shrink(),
              ),
        ),
      );
      expect(controller.hostAttached, isTrue);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(controller.hostAttached, isFalse);
      controller.dispose();
    });

    test(
      'requestDisplay queues and shows when host attached & resumed',
      () async {
        final events = <NotificationManagerEvent>[];
        final bus = NotificationManagerEventBus(onEvent: (e) => events.add(e));
        final controller = NotificationManagerInAppController(
          config: const NotificationManagerInAppConfig(),
          events: bus,
          clock: () => DateTime(2026, 1, 1),
        );

        final payload = _payload(type: NotificationManagerTypes.promo);
        expect(controller.requestDisplay(payload), isTrue);
        expect(controller.pendingCount, 1);
        expect(controller.isShowing, isFalse);

        controller.attachHost();
        controller.setAppResumed(true);
        expect(controller.isShowing, isTrue);
        expect(controller.pendingCount, 0);

        final impression = events.where(
          (e) => e.name == NotificationManagerEventNames.inAppMessageImpression,
        );
        expect(impression, hasLength(1));

        controller.dispose();
      },
    );

    test('requestDisplay returns false when disabled or style none', () async {
      final controller = NotificationManagerInAppController(
        config: const NotificationManagerInAppConfig(enabled: false),
        events: NotificationManagerEventBus(),
      );
      expect(controller.requestDisplay(_payload()), isFalse);
      controller.dispose();

      final controller2 = NotificationManagerInAppController(
        config: const NotificationManagerInAppConfig(),
        events: NotificationManagerEventBus(),
      );
      expect(
        controller2.requestDisplay(
          _payload(style: NotificationManagerStyles.none),
        ),
        isFalse,
      );
      controller2.dispose();
    });

    test('tap selects action and emits clicked then advances queue', () async {
      final bus = NotificationManagerEventBus();
      final controller = NotificationManagerInAppController(
        config: const NotificationManagerInAppConfig(),
        events: bus,
      );
      final payload = _payload(
        actions: [const NotifyAction(id: 'a1', title: 'A')],
      );
      controller.requestDisplay(payload);
      controller.attachHost();
      controller.setAppResumed(true);

      controller.selectAction('a1');

      // Stream delivery is asynchronous; recent is synchronous and reliable.
      final clicked = bus.recent.where(
        (e) => e.name == NotificationManagerEventNames.inAppMessageClicked,
      );
      expect(clicked, hasLength(1));
      expect(clicked.first.attributes['action_id'], 'a1');
      expect(controller.isShowing, isFalse);

      controller.dispose();
    });

    test('dismiss reason timeout and user are emitted correctly', () async {
      final bus = NotificationManagerEventBus();
      final controller = NotificationManagerInAppController(
        config: const NotificationManagerInAppConfig(
          defaultDuration: Duration.zero,
        ),
        events: bus,
        clock: () => DateTime(2026, 1, 1),
      );
      controller.requestDisplay(_payload());
      controller.attachHost();
      controller.setAppResumed(true);
      expect(controller.isShowing, isTrue);

      controller.dismiss(NotificationManagerInAppDismissReason.user);
      expect(controller.isShowing, isFalse);

      final dismissed = bus.recent.where(
        (e) => e.name == NotificationManagerEventNames.inAppMessageDismissed,
      );
      expect(dismissed, hasLength(1));
      expect(dismissed.first.attributes['reason'], 'user');

      controller.dispose();
    });
  });

  group('audio controller validation and failure safety', () {
    test('play rejects invalid id and unsafe url without throwing', () async {
      final platform = _FakePlatform();
      final notificationManager = NotificationManager(platform: platform);
      await notificationManager.configure(const NotificationManagerConfig());

      final audio = notificationManager.audio;

      expect(
        await audio.play(id: 'bad id!', url: 'https://example.com/a.mp3'),
        isFalse,
      );
      expect(
        await audio.play(id: 'ok', url: 'http://example.com/a.mp3'),
        isFalse,
      );
      expect(
        await audio.play(id: 'ok', url: 'ftp://example.com/a.mp3'),
        isFalse,
      );
      expect(await audio.play(id: 'ok', url: 'javascript:alert(1)'), isFalse);
      expect(await audio.play(id: 'ok', url: ''), isFalse);

      final errors = notificationManager.recentEvents.where(
        (e) => e.name == NotificationManagerEventNames.audioPlaybackError,
      );
      expect(errors, hasLength(5));

      await notificationManager.dispose();
    });

    test(
      'play accepts https url and reports state via handleNativeState',
      () async {
        final platform = _FakePlatform(
          audioState: const NotificationManagerAudioNativeState(
            status: NotificationManagerAudioStatus.playing,
            audioId: 'a1',
            durationMs: 30000,
          ),
        );
        final notificationManager = NotificationManager(platform: platform);
        await notificationManager.configure(const NotificationManagerConfig());

        final audio = notificationManager.audio;
        expect(
          await audio.play(id: 'a1', url: 'https://example.com/a.mp3'),
          isTrue,
        );
        expect(audio.current.isPlaying, isTrue);
        expect(audio.current.durationMs, 30000);

        // Simulate native state change (pause).
        audio.handleNativeState(
          const NotificationManagerAudioNativeState(
            status: NotificationManagerAudioStatus.paused,
            audioId: 'a1',
            positionMs: 5000,
          ),
        );
        expect(audio.current.isPaused, isTrue);
        expect(audio.current.positionMs, 5000);

        await notificationManager.dispose();
      },
    );

    test('pause/resume/stop/seek return false when nothing active', () async {
      final notificationManager = NotificationManager(
        platform: _FakePlatform(),
      );
      await notificationManager.configure(const NotificationManagerConfig());

      final audio = notificationManager.audio;
      expect(await audio.pause(), isFalse);
      expect(await audio.resume(), isFalse);
      expect(await audio.stop(), isTrue); // idempotent
      expect(await audio.seek(const Duration(seconds: 1)), isFalse);

      await notificationManager.dispose();
    });
  });
}

class _FakeAdapter implements NotificationManagerNavigationAdapter {
  _FakeAdapter({required this.name, this.handledRoutes = const {}});

  @override
  final String name;
  final Set<String> handledRoutes;
  bool handled = false;
  NotifyNavigation? lastTarget;

  @override
  Future<bool> get isReady async => true;

  @override
  Stream<bool> get onReadinessChanged => const Stream<bool>.empty();

  @override
  Future<bool> navigate(NotifyNavigation target) async {
    handled = true;
    lastTarget = target;
    return handledRoutes.contains(target.route);
  }
}
