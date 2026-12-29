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

## Contents

- [Features](#features)
- [Before vs After](#before-vs-after-same-features-74-less-code)
- [Feature gallery](#feature-gallery)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Custom in-app notifications](#custom-in-app-notifications)
- [Inbox](#inbox)
- [Navigation](#navigation)
- [Audio notifications](#audio-notifications)
- [Events](#events)
- [Configuration reference](#configuration-reference)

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

## Before vs After: same features, 74% less code

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/comparison.svg" alt="Without package vs with notification_manager_flutter" width="100%" />
</p>

Both sides below build the **exact same Flutter sample app**: FCM init + permission + token +
refresh, foreground notification, tap & cold-start navigation, local notification and inbox read.

| | ❌ Without package | ✅ With `notification_manager_flutter` |
| --- | --- | --- |
| **Dependencies** | **4 packages**<br/>`firebase_core`<br/>`firebase_messaging`<br/>`flutter_local_notifications`<br/>`shared_preferences` | **1 package**<br/>`notification_manager_flutter: ^1.0.5`<br/>_protocol, platform interface, native engines, FCM, FIAM and shared_preferences come transitively_ |
| **App code** | **187 lines** | **83 lines** |
| **Integration logic** _(excluding widgets)_ | **146 lines** | **38 lines (−74%)** |
| Push: token, refresh, foreground, background, taps, cold start | Manual (~60–90 lines) | Built into `configure()` |
| Local notifications + Android channels | Manual (~120–180 lines) | `showLocalNotification()` / `scheduleLocalNotification()` |
| In-app UI | Basic `MaterialBanner` only | 8 styles, queue, animations, theming, custom builders |
| Inbox | Manual JSON + SharedPreferences | Persistent inbox + read/unread + sync contract |
| Navigation / deep links | Manual | Adapters + readiness queue + fallback + dedupe |
| Audio notifications | Manual player + native setup | Built-in audio controller |
| Android + iOS native engines | Write & maintain yourself | **~4,300 lines included** |

### One-time setup — same for both

The package removes **app glue code**, not platform requirements. Both approaches need:

- Firebase project with Android (`google-services.json`) and iOS (`GoogleService-Info.plist`) apps
- Android `minSdk 24`; iOS 15.0+ with Push Notifications and Background Modes (remote notifications)
- APNs key uploaded to Firebase; Notification Service Extension for rich media
  (`NotificationManagerNotificationService.swift` template is included)
- Backend stores the FCM token (`NotificationManager.instance.deviceToken`) and sends FCM HTTP v1
  payloads in the shared schema (`NotificationManagerFcmCodec.toFcmMessage(payload)`)

### Extra features you would have to build yourself

| Extra feature | Code you avoid | With `notification_manager_flutter` |
| --- | --- | --- |
| 8 styled in-app notifications + animations + queue + theming | +250–500 lines | Built in |
| Scheduling / cancel / pending notifications | +40–70 lines | Built in |
| Audio notifications + lock-screen controls | +150–300 lines | Built in |
| Deep-link safety, action buttons, cold-start queue, dedupe, badge | +100–200 lines | Built in |
| Android Kotlin + iOS Swift engines + Notification Service Extension | ~4,300 lines maintained | Included in `notification_manager_platform_interface` |

### Exact code — without package (187 lines)

<details>
<summary><b>Expand full sample (187 lines)</b> — tap to view the complete <code>lib/main.dart</code></summary>

```yaml
# pubspec.yaml
dependencies:
  flutter:
    sdk: flutter
  firebase_core: ^5.3.0
  firebase_messaging: ^17.2.0
  flutter_local_notifications: ^19.0.0
  shared_preferences: ^2.5.6
```

```dart
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();
final FlutterLocalNotificationsPlugin localNotifications =
    FlutterLocalNotificationsPlugin();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  await localNotifications.initialize(
    const InitializationSettings(
      android: AndroidInitializationSettings('ic_notification'),
      iOS: DarwinInitializationSettings(),
    ),
    onDidReceiveNotificationResponse: (response) {
      final data = jsonDecode(response.payload ?? '{}') as Map<String, dynamic>;
      final route = data['route'] as String?;
      if (route != null) navigatorKey.currentState?.pushNamed(route);
    },
  );
  await localNotifications
      .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>()
      ?.createNotificationChannel(
        const AndroidNotificationChannel(
          'orders',
          'Orders',
          importance: Importance.high,
        ),
      );
  await FirebaseMessaging.instance.requestPermission();
  final token = await FirebaseMessaging.instance.getToken();
  debugPrint('FCM token: $token');
  FirebaseMessaging.instance.onTokenRefresh.listen((newToken) {
    debugPrint('New FCM token: $newToken');
  });
  FirebaseMessaging.onMessage.listen(_onForegroundMessage);
  FirebaseMessaging.onMessageOpenedApp.listen((message) {
    final route = message.data['route'] as String?;
    if (route != null) navigatorKey.currentState?.pushNamed(route);
  });
  final initial = await FirebaseMessaging.instance.getInitialMessage();
  final initialRoute = initial?.data['route'] as String?;
  if (initialRoute != null) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      navigatorKey.currentState?.pushNamed(initialRoute);
    });
  }
  runApp(const MyApp());
}

Future<void> _onForegroundMessage(RemoteMessage message) async {
  final data = message.data;
  final id = data['id'] as String? ?? DateTime.now().millisecondsSinceEpoch.toString();
  final title = message.notification?.title ?? data['title'] as String? ?? 'Notification';
  final body = message.notification?.body ?? data['body'] as String? ?? '';
  final payload = jsonEncode(data);
  await localNotifications.show(
    id.hashCode,
    title,
    body,
    const NotificationDetails(
      android: AndroidNotificationDetails(
        'orders',
        'Orders',
        importance: Importance.high,
        priority: Priority.high,
      ),
      iOS: DarwinNotificationDetails(),
    ),
    payload: payload,
  );
  await _saveToInbox(id, title, body, data);
  final context = navigatorKey.currentContext;
  if (context != null) {
    ScaffoldMessenger.of(context).showMaterialBanner(
      MaterialBanner(
        content: Text('$title\n$body'),
        actions: [
          TextButton(
            onPressed: () {
              ScaffoldMessenger.of(context).hideCurrentMaterialBanner();
              final route = data['route'] as String?;
              if (route != null) navigatorKey.currentState?.pushNamed(route);
            },
            child: const Text('Open'),
          ),
        ],
      ),
    );
  }
}

Future<void> _saveToInbox(
  String id,
  String title,
  String body,
  Map<String, dynamic> data,
) async {
  final prefs = await SharedPreferences.getInstance();
  final raw = prefs.getStringList('inbox') ?? <String>[];
  if (raw.any((e) => (jsonDecode(e) as Map<String, dynamic>)['id'] == id)) return;
  raw.insert(0, jsonEncode({'id': id, 'title': title, 'body': body, 'data': data, 'read': false}));
  await prefs.setStringList('inbox', raw);
}

Future<int> unreadCount() async {
  final prefs = await SharedPreferences.getInstance();
  final raw = prefs.getStringList('inbox') ?? <String>[];
  return raw.where((e) => (jsonDecode(e) as Map<String, dynamic>)['read'] == false).length;
}

Future<void> markAllRead() async {
  final prefs = await SharedPreferences.getInstance();
  final raw = prefs.getStringList('inbox') ?? <String>[];
  final items = raw.map((e) => jsonDecode(e) as Map<String, dynamic>).toList();
  for (final item in items) {
    item['read'] = true;
  }
  await prefs.setStringList('inbox', items.map(jsonEncode).toList());
}

Future<void> showTestNotification() async {
  final data = {'id': 'welcome_1', 'route': '/home'};
  final id = 'welcome_1';
  final title = 'Welcome 👋';
  final body = 'Local notifications are working';
  await localNotifications.show(
    id.hashCode,
    title,
    body,
    const NotificationDetails(
      android: AndroidNotificationDetails('orders', 'Orders'),
      iOS: DarwinNotificationDetails(),
    ),
    payload: jsonEncode(data),
  );
  await _saveToInbox(id, title, body, data);
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: navigatorKey,
      routes: {
        '/home': (_) => const HomePage(),
        '/orders': (_) => const Scaffold(body: Center(child: Text('Orders'))),
      },
      home: const HomePage(),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('MyApp')),
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FilledButton(
              onPressed: showTestNotification,
              child: const Text('Show local notification'),
            ),
            TextButton(
              onPressed: markAllRead,
              child: const Text('Mark inbox read'),
            ),
          ],
        ),
      ),
    );
  }
}
```

</details>

### Exact code — with `notification_manager_flutter` (83 lines)

```yaml
# pubspec.yaml — one dependency is enough
dependencies:
  flutter:
    sdk: flutter
  notification_manager_flutter: ^1.0.5
```

```dart
import 'package:flutter/material.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await NotificationManager.instance.configure(
    const NotificationManagerConfig(
      appName: 'MyApp',
      firebaseEnabled: true,
      autoRequestPermission: true,
      inbox: NotificationManagerInboxConfig(enabled: true, maxItems: 200),
    ),
  );
  NotificationManager.instance.addNavigationAdapter(
    NotificationManagerNavigatorAdapter(navigatorKey),
  );
  NotificationManager.instance.events.listen((event) {
    if (event.name == NotificationManagerEventNames.tokenGenerated ||
        event.name == NotificationManagerEventNames.tokenRefreshed) {
      debugPrint('Send ${NotificationManager.instance.deviceToken} to backend');
    }
  });
  runApp(const MyApp());
}

void showTestNotification() {
  final payload = NotifyPayloadParser.parse({
    'id': 'welcome_1',
    'type': NotificationManagerTypes.system,
    'title': 'Welcome 👋',
    'body': 'Local notifications are working',
    'navigation': {'route': '/home'},
  }).payload!;
  NotificationManager.instance.showLocalNotification(payload);
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: navigatorKey,
      builder: (context, child) => NotificationManagerInAppHost(
        controller: NotificationManager.instance.inApp,
        child: child ?? const SizedBox.shrink(),
      ),
      routes: {
        '/home': (_) => const HomePage(),
        '/orders': (_) => const Scaffold(body: Center(child: Text('Orders'))),
      },
      home: const HomePage(),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('MyApp')),
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FilledButton(
              onPressed: showTestNotification,
              child: const Text('Show local notification'),
            ),
            TextButton(
              onPressed: () => NotificationManager.instance.inbox.markAllRead(),
              child: const Text('Mark inbox read'),
            ),
          ],
        ),
      ),
    );
  }
}
```

---

## Feature gallery

Every feature ships in the SDK with a clean API — previews below show the actual UI and capability of each module.

| Feature | Preview |
| --- | --- |
| **[FCM Push Transport](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#push-notifications-fcm)** — Token, auto refresh, foreground messages, background & cold-start taps. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-push.svg" alt="FCM Push Transport" width="100%" /> |
| **[Local Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#parse-and-show-a-local-notification)** — Show, schedule, cancel and pending list with Android channels. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-local.svg" alt="Local Notifications" width="100%" /> |
| **[Custom In-App UI](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#custom-in-app-notifications)** — 8 built-in styles, queue, animations, theming and custom builders. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-in-app.svg" alt="Custom In-App UI" width="100%" /> |
| **[Persistent Inbox](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#inbox)** — Unread counts, paging, read/delete and optional backend sync. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-inbox.svg" alt="Persistent Inbox" width="100%" /> |
| **[Navigation & Deep Links](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#navigation)** — Navigator + GoRouter adapters, readiness queue, fallback routes and safe links. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-navigation.svg" alt="Navigation & Deep Links" width="100%" /> |
| **[Audio Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#audio-notifications)** — HTTPS streaming player, lock-screen controls and playback state events. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-audio.svg" alt="Audio Notifications" width="100%" /> |
| **[Unified Event Stream](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#events)** — 25+ canonical event names shared across Flutter, React Native, Kotlin and Swift. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-events.svg" alt="Unified Event Stream" width="100%" /> |
| **[Firebase In-App Messaging](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#configuration-reference)** — Optional FIAM bridge with availability check and impression events. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-fiam.svg" alt="Firebase In-App Messaging" width="100%" /> |
| **[Native Engines Bundled](https://pub.dev/packages/notification_manager_platform_interface)** — Android Kotlin engine + iOS Swift engine and Notification Service Extension template (~4,300 lines included). | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-native.svg" alt="Native Engines Bundled" width="100%" /> |
| **[One Shared Payload Schema](https://pub.dev/packages/notification_manager_protocol)** — Same JSON payload, validation and FCM mapping across Dart, TypeScript and your backend. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-protocol.svg" alt="One Shared Payload Schema" width="100%" /> |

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
