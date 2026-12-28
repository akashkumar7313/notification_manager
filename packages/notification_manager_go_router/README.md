# notification_manager_go_router

<p>
  <a href="https://pub.dev/packages/notification_manager_go_router"><img src="https://img.shields.io/pub/v/notification_manager_go_router?style=flat-square&color=8B5CF6" alt="pub.dev version" /></a>
  <a href="https://pub.dev/packages/notification_manager_go_router/score"><img src="https://img.shields.io/pub/points/notification_manager_go_router?style=flat-square&color=22C55E" alt="pub.dev points" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

Optional [GoRouter](https://pub.dev/packages/go_router) navigation adapter for the
[`notification_manager_flutter`](https://pub.dev/packages/notification_manager_flutter) Flutter SDK.

## Installation

```bash
flutter pub add notification_manager_flutter notification_manager_go_router
```

## Usage

```dart
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';
import 'package:notification_manager_go_router/notification_manager_go_router.dart';

final router = GoRouter(
  routes: [
    GoRoute(path: '/', builder: (context, state) => const HomeScreen()),
    GoRoute(path: '/orders/:id', builder: (context, state) => OrderScreen(
      id: state.pathParameters['id']!,
    )),
  ],
);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  NotificationManager.instance.addNavigationAdapter(
    NotificationManagerGoRouterAdapter(router: router),
  );
  runApp(MaterialApp.router(routerConfig: router));
}
```

### Readiness gating

If GoRouter is created asynchronously (for example after auth/config loads), pass a
`ValueListenable<bool>` as `readiness`. Notification Manager queues targets until the adapter is
ready:

```dart
final ready = ValueNotifier<bool>(false);
NotificationManager.instance.addNavigationAdapter(
  NotificationManagerGoRouterAdapter(router: router, readiness: ready),
);
// after the router's first frame:
ready.value = true;
```

### Target mapping

- `route` → `GoRouter.go(route)` with `params` appended as query parameters.
- `deep_link` → converted to a path; `https`/`http` drop scheme and host, custom schemes keep the
  host as a path prefix (`myapp://orders/1?tab=x` → `/orders/1?tab=x`).
- Missing route/deep link → `/`.
- Unsafe links are rejected by the protocol parser before they reach the adapter.

## License

MIT © 2026 Akash Kumar Prajapati (Notification Manager). Built by
[Akash Kumar Prajapati](https://www.linkedin.com/in/akash-kumar-prajapati/).
See [LICENSE](LICENSE).
