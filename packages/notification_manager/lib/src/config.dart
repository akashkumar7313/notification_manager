import 'package:flutter/widgets.dart';
import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart'
    show NotificationManagerNotificationChannel;
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import 'events.dart';
import 'in_app/in_app_theme.dart';
import 'inbox/inbox_sync.dart';

/// Custom renderer for every in-app style. When set on [NotificationManagerInAppConfig],
/// it replaces all built-in styles.
typedef NotificationManagerInAppCustomBuilder =
    Widget Function(
      BuildContext context,
      NotifyPayload payload,
      NotificationManagerInAppActions actions,
    );

/// Replacement for the default `Image.network` used for notification images
/// (for example a cached-image widget).
typedef NotificationManagerInAppImageBuilder =
    Widget Function(BuildContext context, String url, BoxFit fit);

/// Replacement for the default Material icons used by the built-in styles.
typedef NotificationManagerInAppIconBuilder =
    Widget Function(BuildContext context, String iconKey, double size);

/// Callbacks handed to in-app widgets. Custom builders use these to report
/// interaction back to NotificationManager so events, inbox state and navigation stay
/// consistent with the built-in styles.
class NotificationManagerInAppActions {
  const NotificationManagerInAppActions({
    required this.tap,
    required this.selectAction,
    required this.dismiss,
  });

  /// The user tapped the notification body (navigate + dismiss).
  final VoidCallback tap;

  /// The user tapped the action button with [actionId] (navigate + dismiss).
  final void Function(String actionId) selectAction;

  /// The user dismissed the notification (close button / swipe).
  final VoidCallback dismiss;
}

/// Custom in-app UI settings.
class NotificationManagerInAppConfig {
  const NotificationManagerInAppConfig({
    this.enabled = true,
    this.maxQueue = 4,
    this.defaultPosition = NotificationManagerInAppPosition.top,
    this.defaultDuration = const Duration(seconds: 5),
    this.defaultDismissible = true,
    this.animation = const NotificationManagerInAppAnimationConfig(),
    this.theme = const NotificationManagerInAppTheme(),
    this.builder,
    this.imageBuilder,
    this.iconBuilder,
    this.pauseWhenBackgrounded = true,
  });

  /// Master switch for the custom in-app UI. When `false`, foreground
  /// notifications skip the custom UI (and fall back to the system
  /// notification only when [NotificationManagerConfig.showSystemNotificationInForeground]
  /// is `true`).
  final bool enabled;

  /// Maximum number of notifications waiting behind the one on screen. When
  /// full, the oldest waiting notification is dropped with an
  /// `inapp_message_display_error` (`queue_overflow`) event.
  final int maxQueue;

  /// `top` or `bottom`; overridden by `payload.inApp.position`.
  final String defaultPosition;

  /// Auto-dismiss delay; overridden by `payload.inApp.durationMs`.
  /// `Duration.zero` keeps the message on screen until tapped or dismissed.
  final Duration defaultDuration;

  /// Whether the user may dismiss the message; overridden by
  /// `payload.inApp.dismissible`.
  final bool defaultDismissible;

  final NotificationManagerInAppAnimationConfig animation;
  final NotificationManagerInAppTheme theme;
  final NotificationManagerInAppCustomBuilder? builder;
  final NotificationManagerInAppImageBuilder? imageBuilder;
  final NotificationManagerInAppIconBuilder? iconBuilder;

  /// Pause the auto-dismiss timer while the app is not resumed, and wait for
  /// the app to return to the foreground before showing the next message.
  final bool pauseWhenBackgrounded;
}

/// Navigation engine settings.
class NotificationManagerNavigationConfig {
  const NotificationManagerNavigationConfig({
    this.fallbackRoute,
    this.fallbackParams = const <String, String>{},
    this.maxPending = 10,
  });

  /// Route tried once when no adapter handles the target. Must be a safe route
  /// (see `NotifyLinkPolicy.isSafeRoute`).
  final String? fallbackRoute;

  /// Base parameters passed to [fallbackRoute]. The original target's
  /// parameters are merged on top.
  final Map<String, String> fallbackParams;

  /// Maximum number of targets waiting for a navigation adapter to become
  /// ready. When exceeded, the oldest waiting target is dropped.
  final int maxPending;
}

/// Inbox settings.
class NotificationManagerInboxConfig {
  const NotificationManagerInboxConfig({
    this.enabled = true,
    this.maxItems = 200,
    this.storageKey = 'notification_manager_inbox_v1',
    this.sync,
  });

  final bool enabled;
  final int maxItems;
  final String storageKey;

  /// Optional two-way sync implementation against the developer's backend.
  final NotificationManagerInboxSync? sync;
}

/// Audio notification settings.
class NotificationManagerAudioConfig {
  const NotificationManagerAudioConfig({
    this.enabled = true,
    this.allowInsecureUrls = false,
    this.maxCacheBytes = 64 * 1024 * 1024,
    this.maxFileBytes = 25 * 1024 * 1024,
  });

  final bool enabled;

  /// Allows `http://` audio and artwork URLs. The global
  /// [NotificationManagerConfig.allowInsecureUrls] flag also enables them.
  final bool allowInsecureUrls;

  /// Native audio cache budget (oldest files are evicted first).
  final int maxCacheBytes;

  /// Maximum accepted size of a single downloaded audio file.
  final int maxFileBytes;
}

/// Firebase In-App Messaging (FIAM) settings.
class NotificationManagerFIAMConfig {
  const NotificationManagerFIAMConfig({this.enabled = true});

  final bool enabled;
}

/// Root configuration passed to `NotificationManager.configure`.
class NotificationManagerConfig {
  const NotificationManagerConfig({
    this.appName = 'Notification Manager',
    this.firebaseEnabled = true,
    this.autoRequestPermission = false,
    this.allowInsecureUrls = false,
    this.allowedLinkSchemes = const <String>[],
    this.defaultChannelId = notificationManagerDefaultChannelId,
    this.defaultChannelName = 'General notifications',
    this.defaultChannelDescription = 'General notifications',
    this.channels = const <NotificationManagerNotificationChannel>[],
    this.defaultIcon = 'ic_notification',
    this.notificationColor,
    this.dedupWindow = const Duration(minutes: 5),
    this.showSystemNotificationInForeground = false,
    this.inApp = const NotificationManagerInAppConfig(),
    this.navigation = const NotificationManagerNavigationConfig(),
    this.inbox = const NotificationManagerInboxConfig(),
    this.audio = const NotificationManagerAudioConfig(),
    this.fiam = const NotificationManagerFIAMConfig(),
    this.onEvent,
  });

  final String appName;

  /// Initialise Firebase and enable remote push + FIAM. When `false` (or when
  /// Firebase fails to initialise) all local features still work.
  final bool firebaseEnabled;

  /// Request notification permission automatically after the first frame.
  final bool autoRequestPermission;

  /// Allow `http://` image, deep-link and audio URLs. Defaults to `false`.
  final bool allowInsecureUrls;

  /// Extra URI schemes accepted for deep links (for example `myapp`).
  final List<String> allowedLinkSchemes;

  final String defaultChannelId;
  final String defaultChannelName;
  final String defaultChannelDescription;

  /// Additional Android notification channels created during configure.
  final List<NotificationManagerNotificationChannel> channels;

  /// Android small-icon resource name (without `R.drawable.`), for example
  /// `ic_notification`. Falls back to the launcher icon if the resource is
  /// missing.
  final String defaultIcon;

  /// Android notification accent colour. `null` uses the system default.
  final Color? notificationColor;

  /// Window used to deduplicate repeated foreground deliveries and local
  /// displays with the same notification id.
  final Duration dedupWindow;

  /// When the custom in-app UI is disabled for a foreground push, show it as
  /// a system notification instead.
  final bool showSystemNotificationInForeground;

  final NotificationManagerInAppConfig inApp;
  final NotificationManagerNavigationConfig navigation;
  final NotificationManagerInboxConfig inbox;
  final NotificationManagerAudioConfig audio;
  final NotificationManagerFIAMConfig fiam;

  /// Optional event callback. Equivalent to listening to `NotificationManager.events`.
  final NotificationManagerEventCallback? onEvent;

  /// Map sent to the native engines through `initialize`.
  Map<String, Object?> toNativeConfig() => <String, Object?>{
    'defaultChannelId': defaultChannelId,
    'defaultChannelName': defaultChannelName,
    'defaultChannelDescription': defaultChannelDescription,
    'defaultIcon': defaultIcon,
    'notificationColor': notificationColor?.toARGB32(),
    'dedupWindowMs': dedupWindow.inMilliseconds,
    'channels': channels
        .map((NotificationManagerNotificationChannel c) => c.toMap())
        .toList(growable: false),
    'audio': <String, Object?>{
      'maxCacheBytes': audio.maxCacheBytes,
      'maxFileBytes': audio.maxFileBytes,
      'allowInsecureUrls': audio.allowInsecureUrls || allowInsecureUrls,
      'enabled': audio.enabled,
    },
    'allowInsecureUrls': allowInsecureUrls,
  };
}
