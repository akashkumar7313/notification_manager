<p align="center">
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/banner.gif" alt="Notification Manager Flutter SDK banner" width="100%" />
</p>

<h1 align="center">Notification Manager — Flutter SDK</h1>

<p align="center">
  <a href="https://pub.dev/packages/notification_manager_flutter"><img src="https://img.shields.io/pub/v/notification_manager_flutter?style=flat-square&color=8B5CF6" alt="pub.dev version" /></a>
  <a href="https://pub.dev/packages/notification_manager_flutter/score"><img src="https://img.shields.io/pub/points/notification_manager_flutter?style=flat-square&color=22C55E" alt="pub.dev points" /></a>
  <a href="https://pub.dev/packages/notification_manager_flutter"><img src="https://img.shields.io/pub/likes/notification_manager_flutter?style=flat-square&color=EC4899" alt="pub.dev likes" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license" /></a>
  <a href="https://www.linkedin.com/in/akash-kumar-prajapati/"><img src="https://img.shields.io/badge/author-Akash%20Kumar%20Prajapati-0A66C2?style=flat-square&logo=linkedin" alt="Author" /></a>
</p>

<p align="center">
  <b>One payload. One pipeline.</b><br/>
  Local notifications, Firebase Cloud Messaging push, custom in-app UI, inbox, navigation, events and audio notifications for Flutter.
</p>

---

## Features

| Feature | Status | What you get |
| --- | :---: | --- |
| Local notifications | ✅ | show, schedule, cancel, pending list, Android channels |
| FCM push transport | ✅ | token, refresh, foreground messages, taps, cold-start opens |
| Custom in-app UI | ✅ | 8 built-in styles + custom theme/builders, queue, animations |
| Inbox | ✅ | persisted inbox, pagination, read/unread, delete, optional backend sync |
| Navigation | ✅ | adapter contract, queue, readiness gate, fallback, dedup, deep links |
| Audio notifications | ✅ | HTTPS streaming player, lock-screen controls on Android/iOS |
| Events | ✅ | canonical event names, ring buffer, optional callback |
| Firebase In-App Messaging | ✅ | wrapper around `firebase_in_app_messaging` |
| Android native engine | ✅ | Kotlin engine bundled in `notification_manager_platform_interface` |
| iOS native engine | ✅ | Swift engine + Notification Service Extension template |

**Requirements:** Flutter 3.47+ / Dart 3.12+, Android `minSdk 24`, iOS 15.0+.

---

## Installation

```bash
flutter pub add notification_manager_flutter
```

The SDK declares its own runtime dependencies, so you don't need to add them manually:

| Package | Version | Purpose |
| --- | --- | --- |
| `notification_manager_protocol` | `^1.0.0` | Payload parsing, validation, FCM mapping, events |
| `notification_manager_platform_interface` | `^1.0.0` | Method/event channel codec + Android/iOS native engines |
| `firebase_core` | `^5.3.0` | Firebase bootstrap (optional at runtime) |
| `firebase_messaging` | `^17.2.0` | FCM transport |
| `firebase_in_app_messaging` | `^0.10.3` | Firebase In-App Messaging bridge |
| `shared_preferences` | `^2.5.6` | Default inbox persistence |

Optional GoRouter adapter:

```bash
flutter pub add notification_manager_go_router
```

---

## Quick start

```dart
import 'package:flutter/material.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  await NotificationManager.instance.configure(
    NotificationManagerConfig(
      appName: 'MyApp',
      firebaseEnabled: true, // local features still work if Firebase is missing
      autoRequestPermission: true,
      showSystemNotificationInForeground: false,
      inApp: const NotificationManagerInAppConfig(
        enabled: true,
        defaultPosition: NotificationManagerInAppPosition.top,
        defaultDuration: Duration(seconds: 5),
      ),
      inbox: const NotificationManagerInboxConfig(enabled: true, maxItems: 200),
    ),
  );

  NotificationManager.instance.events.listen((event) {
    debugPrint('${event.name} ${event.attributes}');
  });

  runApp(const MyApp());
}
```

Mount the in-app host above your navigator so custom foreground notifications can render on every screen:

```dart
MaterialApp(
  builder: (context, child) => NotificationManagerInAppHost(
    controller: NotificationManager.instance.inApp,
    child: child ?? const SizedBox.shrink(),
  ),
  home: const HomePage(),
);
```

### Parse and show a local notification

```dart
final result = NotifyPayloadParser.parse({
  'id': 'welcome_1',
  'type': NotificationManagerTypes.system,
  'title': 'Welcome 👋',
  'body': 'Thanks for installing Notification Manager',
  'data': {'screen': 'home'},
});

final payload = result.payload;
if (payload != null) {
  final shown = await NotificationManager.instance.showLocalNotification(payload);
  debugPrint('displayed=${shown.displayed} id=${shown.notificationId}');
}
```

### Schedule a notification

```dart
await NotificationManager.instance.scheduleLocalNotification(
  payload,
  DateTime.now().add(const Duration(minutes: 5)),
);

final pending = await NotificationManager.instance.getPendingLocalNotifications();
await NotificationManager.instance.cancelLocalNotification(payload.id);
```

### Push notifications (FCM)

1. Add your Firebase project files:
   - Android: `android/app/google-services.json`
   - iOS: `ios/Runner/GoogleService-Info.plist`
2. Enable Push Notifications and Background Modes (remote notifications) in Xcode.
3. For iOS rich images and action handling, copy
   [`NotificationManagerNotificationService.swift`](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_platform_interface/ios/Classes/NotificationManagerNotificationService.swift)
   into a Notification Service Extension target.
4. Send payloads using the shared schema. The server helper
   `NotificationManagerFcmCodec.toFcmMessage(payload)` builds an FCM HTTP v1 message
   containing both `notification` and `data.notification_manager_payload`.

```dart
final status = await NotificationManager.instance.requestPermission();
final token = NotificationManager.instance.deviceToken; // send to your backend
```

Without Firebase credentials everything still builds and local features work; remote
transport failures are emitted as `notification_delivery_error` events instead of crashing.

---

## Custom in-app notifications

<p align="center">
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/in-app-styles.gif" alt="Animated preview of custom in-app notification styles" width="100%" />
</p>

8 built-in styles: `minimal`, `material`, `card`, `promo`, `image`, `fullscreen`, `chat`, `order`
(plus `none` to opt out). Style defaults from `type`:

| `type` | Effective style |
| --- | --- |
| `order` | `order` |
| `chat` | `chat` |
| `promo` | `promo` |
| `system` | `material` |
| anything else | `card` |

```dart
final payload = NotifyPayloadParser.parse({
  'id': 'promo_1',
  'type': NotificationManagerTypes.promo,
  'title': 'Summer sale — 50% off',
  'body': 'Today only. Use code SUMMER50.',
  'image': 'https://example.com/banner.jpg',
  'style': NotificationManagerStyles.promo,
  'actions': [
    {'id': 'shop', 'title': 'Shop now', 'navigation': {'route': '/sale'}},
  ],
  'in_app': {'position': 'bottom', 'duration_ms': 8000, 'dismissible': true},
}).payload!;

NotificationManager.instance.inApp.requestDisplay(payload);
```

Customize colors, typography, blur/animations or replace every style with
`NotificationManagerInAppConfig(theme: ..., builder: ..., imageBuilder: ..., iconBuilder: ...)`.

---

## Inbox

```dart
final inbox = NotificationManager.instance.inbox;
await inbox.load();

debugPrint('Unread: ${inbox.unreadCount} / total: ${inbox.length}');
final page = inbox.query(unreadOnly: true, page: 0, pageSize: 20);

await inbox.markRead(payload.id);
await inbox.markAllRead();
await inbox.remove(payload.id);
await inbox.clear();
```

Persisted through `shared_preferences` by default. Provide a custom
`NotificationManagerInboxStore` or a two-way `NotificationManagerInboxSync`
implementation in `NotificationManagerInboxConfig` to sync with your backend.

---

## Navigation

Register an adapter before or after `configure()`. Targets arriving before the adapter is
ready are queued (up to `NotificationManagerNavigationConfig.maxPending`) and flushed in FIFO
order. Configure a `fallbackRoute` when nothing handles the target.

```dart
// Flutter Navigator adapter
final navigatorKey = GlobalKey<NavigatorState>();
final navigatorAdapter = NotificationManagerNavigatorAdapter(navigatorKey);

NotificationManager.instance.addNavigationAdapter(navigatorAdapter);

MaterialApp(
  navigatorKey: navigatorKey,
  navigatorObservers: [navigatorAdapter.observer],
  onGenerateRoute: (settings) => MaterialPageRoute(
    settings: settings,
    builder: (_) => const HomePage(),
  ),
);
```

With GoRouter use the companion package:

```dart
import 'package:notification_manager_go_router/notification_manager_go_router.dart';

final router = GoRouter(routes: [...]);
NotificationManager.instance.addNavigationAdapter(
  NotificationManagerGoRouterAdapter(router: router),
);
```

Navigation payload fields: `route`, `params`, `deep_link`. Deep links only allow safe schemes;
`javascript:`, `data:`, `file:`, `vbscript:`, `blob:` and `about:` are always rejected.

---

## Audio notifications

```dart
final ok = await NotificationManager.instance.audio.playAudioNotification(
  id: 'audio_1',
  url: 'https://example.com/tone.mp3', // HTTPS by default
  title: 'New order',
  artist: 'MyApp',
  artworkUrl: 'https://example.com/art.jpg',
);

await NotificationManager.instance.audio.pause();
await NotificationManager.instance.audio.resume();
await NotificationManager.instance.audio.seek(const Duration(seconds: 15));
await NotificationManager.instance.audio.stop();
```

Listen to `audio_playback_state_changed` / `audio_playback_error` or use
`NotificationManager.instance.audio.state` with `ValueListenableBuilder`.

---

## Badges, channels & permissions

```dart
await NotificationManager.instance.requestPermission();
await NotificationManager.instance.openNotificationSettings();
await NotificationManager.instance.setBadgeCount(3);
final count = await NotificationManager.instance.getBadgeCount();

await NotificationManager.instance.createNotificationChannel(
  const NotificationManagerNotificationChannel(
    id: 'orders',
    name: 'Orders',
    description: 'Order updates',
    importance: NotificationManagerChannelImportance.high,
  ),
);
```

---

## Events

All events share canonical names across Flutter, React Native, Kotlin and Swift
(`NotificationManagerEventNames`) and are available from `NotificationManager.instance.events`
and the optional `NotificationManagerConfig.onEvent` callback.

Common events: `sdk_initialized`, `token_generated`, `token_refreshed`, `permission_granted`,
`permission_denied`, `notification_received`, `notification_displayed`, `notification_clicked`,
`notification_action_clicked`, `notification_opened`, `notification_dismissed`,
`notification_delivery_error`, `notification_scheduled`, `notification_read`,
`notification_deleted`, `inbox_updated`, `inapp_message_impression`, `inapp_message_clicked`,
`inapp_message_dismissed`, `navigation_completed`, `navigation_failed`,
`audio_playback_state_changed`, `audio_playback_error`.

---

## Configuration reference

`NotificationManagerConfig` highlights:

- `appName`, `firebaseEnabled`, `autoRequestPermission`
- `allowInsecureUrls`, `allowedLinkSchemes` (security defaults reject insecure URLs)
- `defaultChannelId`, `defaultChannelName`, `defaultChannelDescription`, `channels`
- `defaultIcon`, `notificationColor`, `dedupWindow`
- `showSystemNotificationInForeground`
- `inApp`: enable, queue size, position, duration, dismissible, theme, animations, builders
- `navigation`: `fallbackRoute`, `fallbackParams`, `maxPending`
- `inbox`: enabled, max items, storage key, sync
- `audio`: enabled, URL policy, cache budgets
- `fiam`: Firebase In-App Messaging wrapper toggle
- `onEvent`: optional event callback

---

## Links

- [Source & issues](https://github.com/akashkumar7313/notification_manager)
- [Protocol package](https://pub.dev/packages/notification_manager_protocol)
- [Platform interface](https://pub.dev/packages/notification_manager_platform_interface)
- [GoRouter adapter](https://pub.dev/packages/notification_manager_go_router)
- [React Native SDK](https://www.npmjs.com/package/notification-manager-react-native)
- [Changelog](CHANGELOG.md)

## Author & license

Built by **Akash Kumar Prajapati** — [LinkedIn](https://www.linkedin.com/in/akash-kumar-prajapati/).

MIT License © 2026 Akash Kumar Prajapati (Notification Manager). See [LICENSE](LICENSE).
