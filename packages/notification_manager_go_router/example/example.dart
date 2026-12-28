import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:notification_manager_go_router/notification_manager_go_router.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';

void main() {
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => const Scaffold(body: Text('Home')),
      ),
      GoRoute(
        path: '/orders/:id',
        builder: (_, state) =>
            Scaffold(body: Text('Order ${state.pathParameters['id']}')),
      ),
    ],
  );

  NotificationManager.instance.addNavigationAdapter(
    NotificationManagerGoRouterAdapter(router: router),
  );

  runApp(MaterialApp.router(routerConfig: router));
}
