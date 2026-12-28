import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import 'navigation_adapter.dart';

/// Maps a parsed deep link to a Flutter named route location (path only).
/// Return `null` when the link cannot be mapped.
typedef NotificationManagerDeepLinkResolver = String? Function(Uri uri);

/// Navigation adapter for Flutter's built-in [Navigator].
///
/// * `target.route` is pushed with `Navigator.pushNamed`, receiving
///   `target.params` (plus any query parameters of a deep link) as
///   `arguments`.
/// * When `route` is absent, `target.deep_link` is converted to a location:
///   `https://host/orders/1?tab=x` and `myapp://orders/1?tab=x` both become
///   `/orders/1` with `{'tab': 'x', ...target.params}` as arguments. Use
///   [deepLinkResolver] for custom mappings.
///
/// Readiness: the adapter is ready once `navigatorKey.currentState` exists.
/// Add [observer] to the `MaterialApp`/`WidgetsApp` `navigatorObservers` so
/// cold-start navigation queued before the first frame is flushed as soon as
/// the initial route is pushed. Calling [markReady] manually also works.
class NotificationManagerNavigatorAdapter
    implements NotificationManagerNavigationAdapter {
  NotificationManagerNavigatorAdapter(
    this.navigatorKey, {
    this.deepLinkResolver,
    this.name = 'flutter_navigator',
  });

  final GlobalKey<NavigatorState> navigatorKey;
  final NotificationManagerDeepLinkResolver? deepLinkResolver;

  @override
  final String name;

  final StreamController<bool> _readiness = StreamController<bool>.broadcast();
  late final NavigatorObserver observer = _NotificationManagerNavigatorObserver(
    this,
  );

  @override
  Future<bool> get isReady async => navigatorKey.currentState != null;

  @override
  Stream<bool> get onReadinessChanged => _readiness.stream;

  /// Signals that the navigator is mounted.
  void markReady() {
    if (!_readiness.isClosed) _readiness.add(true);
  }

  @override
  Future<bool> navigate(NotifyNavigation target) async {
    final NavigatorState? navigator = navigatorKey.currentState;
    if (navigator == null) return false;

    String? location;
    Map<String, String> arguments = <String, String>{...target.params};

    if (target.route != null) {
      location = target.route;
    } else if (target.deepLink != null) {
      final Uri? uri = Uri.tryParse(target.deepLink!);
      if (uri == null) return false;
      if (deepLinkResolver != null) {
        location = deepLinkResolver!(uri);
      } else {
        location = _defaultLocation(uri);
        arguments = <String, String>{...uri.queryParameters, ...arguments};
      }
    }
    if (location == null || location.isEmpty) return false;
    if (!location.startsWith('/')) location = '/$location';

    try {
      final Future<void> pushed = navigator.pushNamed<void>(
        location,
        arguments: arguments.isEmpty ? null : arguments,
      );
      // Only the synchronous part of pushNamed tells us whether a route was
      // generated; the returned future completes when the route is popped.
      unawaited(pushed.then<void>((void _) {}, onError: (Object _) {}));
      return true;
    } catch (_) {
      // No route generator for this location: let the next adapter or the
      // fallback route handle the target.
      return false;
    }
  }

  String? _defaultLocation(Uri uri) {
    final String scheme = uri.scheme.toLowerCase();
    if (scheme == 'https' || scheme == 'http') {
      return uri.path.isEmpty ? '/' : uri.path;
    }
    // Custom scheme: myapp://orders/123 -> /orders/123, myapp:///orders -> /orders
    final String path = uri.path.isEmpty ? '/' : uri.path;
    if (uri.host.isEmpty) return path;
    return '/${uri.host}$path';
  }
}

class _NotificationManagerNavigatorObserver extends NavigatorObserver {
  _NotificationManagerNavigatorObserver(this._adapter);

  final NotificationManagerNavigatorAdapter _adapter;

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    _adapter.markReady();
  }

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    _adapter.markReady();
  }
}
