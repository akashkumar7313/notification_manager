import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';

/// Navigation adapter that routes NotificationManager targets through [GoRouter].
///
/// * `target.route` is opened with `GoRouter.go`. [target.params] are appended
///   as query parameters.
/// * `target.deepLink` is converted to a path (scheme and host are dropped for
///   `https`/`http` links; query parameters are preserved). Custom schemes keep
///   their host as a path prefix, e.g. `myapp://orders/1?tab=x` becomes
///   `/orders/1?tab=x`.
///
/// Readiness is driven by the optional [readiness] [ValueListenable]. When
/// none is supplied the adapter reports itself as ready immediately, which is
/// appropriate when GoRouter is configured in `MaterialApp.router` and the
/// navigator is available by the time the first notification arrives.
class NotificationManagerGoRouterAdapter
    implements NotificationManagerNavigationAdapter {
  NotificationManagerGoRouterAdapter({
    required this._router,
    ValueListenable<bool>? readiness,
    this._name = 'go_router',
  }) : _readiness = readiness ?? ValueNotifier<bool>(true) {
    _readinessController = StreamController<bool>.broadcast(
      onListen: _onListen,
    );
    _readiness.addListener(_onReadinessChanged);
    _onListen();
  }

  final GoRouter _router;
  final ValueListenable<bool> _readiness;
  final String _name;
  late final StreamController<bool> _readinessController;

  void _onListen() {
    if (!_readinessController.isClosed) {
      _readinessController.add(_readiness.value);
    }
  }

  @override
  String get name => _name;

  /// Current readiness flag. Set to `false` to pause navigation (targets are
  /// queued by the navigation manager) and `true` to resume and flush them.
  ValueListenable<bool> get readiness => _readiness;

  @override
  Future<bool> get isReady async => _readiness.value;

  @override
  Stream<bool> get onReadinessChanged => _readinessController.stream;

  void _onReadinessChanged() {
    if (!_readinessController.isClosed) {
      _readinessController.add(_readiness.value);
    }
  }

  /// Navigates to [target] via `GoRouter.go`. Returns `false` when the adapter
  /// is not ready; otherwise returns `true` when the call was made without
  /// throwing. Route errors (unknown location) are surfaced by GoRouter's own
  /// error handler, not by this adapter.
  @override
  Future<bool> navigate(NotifyNavigation target) async {
    if (!_readiness.value) return false;
    try {
      final String location = _location(target);
      _router.go(location);
      return true;
    } catch (_) {
      return false;
    }
  }

  String _location(NotifyNavigation target) {
    String path;
    Map<String, String> query = Map<String, String>.of(target.params);
    if (target.route != null && target.route!.isNotEmpty) {
      path = target.route!;
    } else if (target.deepLink != null && target.deepLink!.isNotEmpty) {
      final Uri? uri = Uri.tryParse(target.deepLink!);
      if (uri != null) {
        final String scheme = uri.scheme.toLowerCase();
        final bool isCustom = scheme != 'https' && scheme != 'http';
        if (isCustom && uri.host.isNotEmpty) {
          path = '/${uri.host}${uri.path.isEmpty ? '/' : uri.path}';
        } else {
          path = uri.path.isEmpty ? '/' : uri.path;
        }
        query.addAll(uri.queryParameters);
      } else {
        path = '/';
      }
    } else {
      return '/';
    }
    if (!path.startsWith('/')) path = '/$path';
    final Uri uri = Uri(path: path, queryParameters: query);
    return uri.toString();
  }
}
