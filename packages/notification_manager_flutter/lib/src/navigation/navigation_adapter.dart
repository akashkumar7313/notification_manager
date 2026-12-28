import 'dart:async';

import 'package:notification_manager_protocol/notification_manager_protocol.dart';

/// Contract for navigation integrations (Flutter Navigator, GoRouter, custom
/// routers, deep-link handlers).
///
/// The navigation manager calls adapters in registration order with the full
/// [NotifyNavigation] target (`route`, `params` and optional `deep_link`). The
/// first adapter whose [navigate] returns `true` handles the target.
///
/// * [isReady] reports whether the adapter can navigate right now (for example
///   the navigator has been mounted). Targets arriving before any adapter is
///   ready are queued and flushed in FIFO order.
/// * [onReadinessChanged] must emit `true` when the adapter becomes ready so
///   queued targets can be flushed. It may be an empty stream for adapters that
///   are always ready.
/// * [navigate] should return `false` (or throw) when it cannot handle the
///   target; NotificationManager catches all errors and never lets them escape.
abstract class NotificationManagerNavigationAdapter {
  /// Short adapter name used in navigation events.
  String get name;

  Future<bool> get isReady;

  Stream<bool> get onReadinessChanged;

  Future<bool> navigate(NotifyNavigation target);
}
