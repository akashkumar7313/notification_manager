import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';
import 'package:notification_manager_go_router/notification_manager_go_router.dart';

void main() {
  group('NotificationManagerGoRouterAdapter', () {
    test('reports ready immediately by default and exposes readiness', () {
      final router = GoRouter(
        routes: [GoRoute(path: '/', builder: (_, _) => const SizedBox())],
      );
      final adapter = NotificationManagerGoRouterAdapter(router: router);

      expect(adapter.name, 'go_router');
      expect((adapter.readiness as ValueNotifier<bool>).value, isTrue);
      expect(adapter.isReady, completion(isTrue));

      (adapter.readiness as ValueNotifier<bool>).value = false;
      expect(adapter.isReady, completion(isFalse));
      (adapter.readiness as ValueNotifier<bool>).value = true;
      expect(adapter.isReady, completion(isTrue));
    });

    test('emits onReadinessChanged when readiness changes', () async {
      final router = GoRouter(
        routes: [GoRoute(path: '/', builder: (_, _) => const SizedBox())],
      );
      final adapter = NotificationManagerGoRouterAdapter(router: router);

      final received = <bool>[];
      final sub = adapter.onReadinessChanged.listen(received.add);
      await Future<void>.delayed(Duration.zero);
      expect(received, [true]);

      (adapter.readiness as ValueNotifier<bool>).value = false;
      (adapter.readiness as ValueNotifier<bool>).value = true;
      await Future<void>.delayed(Duration.zero);
      expect(received, [true, false, true]);

      await sub.cancel();
    });

    test('navigate returns true and go is called when ready', () async {
      final navigatorKey = GlobalKey<NavigatorState>();
      final router = GoRouter(
        navigatorKey: navigatorKey,
        routes: [
          GoRoute(path: '/home', builder: (_, _) => const SizedBox()),
          GoRoute(path: '/orders/1', builder: (_, _) => const SizedBox()),
        ],
      );

      final adapter = NotificationManagerGoRouterAdapter(router: router);

      final ok = await adapter.navigate(
        const NotifyNavigation(route: '/home', params: {'tab': 'x'}),
      );
      expect(ok, isTrue);

      // GoRouter.go dispatches asynchronously; allow a microtask.
      await Future<void>.delayed(Duration.zero);
      expect(
        router.routeInformationProvider.value.uri.toString(),
        '/home?tab=x',
      );
    });

    test('navigate converts deep link to a path', () async {
      final router = GoRouter(
        routes: [
          GoRoute(path: '/orders/1', builder: (_, _) => const SizedBox()),
        ],
      );
      final adapter = NotificationManagerGoRouterAdapter(router: router);

      final ok = await adapter.navigate(
        const NotifyNavigation(deepLink: 'https://example.com/orders/1?tab=x'),
      );
      expect(ok, isTrue);
      await Future<void>.delayed(Duration.zero);
      expect(
        router.routeInformationProvider.value.uri.toString(),
        '/orders/1?tab=x',
      );
    });

    test('navigate returns false when not ready', () async {
      final readiness = ValueNotifier<bool>(false);
      final router = GoRouter(
        routes: [GoRoute(path: '/home', builder: (_, _) => const SizedBox())],
      );
      final adapter = NotificationManagerGoRouterAdapter(
        router: router,
        readiness: readiness,
      );

      final ok = await adapter.navigate(const NotifyNavigation(route: '/home'));
      expect(ok, isFalse);
    });

    test('custom adapter name is used', () {
      final router = GoRouter(
        routes: [GoRoute(path: '/', builder: (_, _) => const SizedBox())],
      );
      final adapter = NotificationManagerGoRouterAdapter(
        router: router,
        name: 'custom',
      );
      expect(adapter.name, 'custom');
    });
  });
}
