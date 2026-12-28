/// GoRouter navigation adapter for the NotificationManager Flutter SDK.
///
/// Register this adapter with `NotificationManager.instance.addNavigationAdapter(...)` so
/// notification taps and action clicks are routed through GoRouter:
///
/// ```dart
/// final goRouter = GoRouter(...);
/// NotificationManager.instance.addNavigationAdapter(
///   NotificationManagerGoRouterAdapter(router: goRouter),
/// );
///
/// // Signal readiness once GoRouter has a navigator (for example after the
/// // first build). Until then, targets are queued and flushed in FIFO order.
/// adapter.readiness.value = true;
/// ```
library;

export 'src/go_router_adapter.dart';
