<p align="center">
  <img src="docs/assets/banner.gif" alt="Notification Manager banner" width="100%" />
</p>

<h1 align="center">Notification Manager</h1>

<p align="center">
  <b>One payload. One pipeline.</b><br/>
  Cross-platform notification SDK for Flutter and React Native — local notifications, FCM push,
  custom in-app UI, inbox, navigation, events and audio notifications.
</p>

<p align="center">
  <a href="https://pub.dev/packages/notification_manager_flutter"><img src="https://img.shields.io/pub/v/notification_manager_flutter?style=flat-square&color=8B5CF6" alt="Flutter SDK on pub.dev" /></a>
  <a href="https://pub.dev/packages/notification_manager_protocol"><img src="https://img.shields.io/pub/v/notification_manager_protocol?style=flat-square&color=8B5CF6" alt="Dart protocol on pub.dev" /></a>
  <a href="https://pub.dev/packages/notification_manager_platform_interface"><img src="https://img.shields.io/pub/v/notification_manager_platform_interface?style=flat-square&color=8B5CF6" alt="Platform interface on pub.dev" /></a>
  <a href="https://pub.dev/packages/notification_manager_go_router"><img src="https://img.shields.io/pub/v/notification_manager_go_router?style=flat-square&color=8B5CF6" alt="GoRouter adapter on pub.dev" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-react-native"><img src="https://img.shields.io/npm/v/notification-manager-react-native?style=flat-square&color=CB3837" alt="React Native SDK on npm" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-protocol"><img src="https://img.shields.io/npm/v/notification-manager-protocol?style=flat-square&color=CB3837" alt="Protocol on npm" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#packages">📦 Packages</a> ·
  <a href="#before-vs-after-same-features-74-less-code">⚡ Before vs After</a> ·
  <a href="#feature-gallery">🖼️ Feature gallery</a> ·
  <a href="#installation">🚀 Installation</a> ·
  <a href="#repository-layout">🗂️ Repository layout</a>
</p>

---

## Packages

| Platform | Registry | Package | Version | Description |
| --- | --- | --- | :---: | --- |
| Flutter | pub.dev | [`notification_manager_flutter`](https://pub.dev/packages/notification_manager_flutter) | 1.0.4 | Main Flutter SDK (install this) |
| Flutter | pub.dev | [`notification_manager_go_router`](https://pub.dev/packages/notification_manager_go_router) | 1.0.2 | GoRouter navigation adapter |
| Dart | pub.dev | [`notification_manager_protocol`](https://pub.dev/packages/notification_manager_protocol) | 1.0.1 | Shared protocol, parser, FCM mapper (Dart) |
| Flutter | pub.dev | [`notification_manager_platform_interface`](https://pub.dev/packages/notification_manager_platform_interface) | 1.0.2 | Method/event channel codec + Android/iOS engines |
| React Native | npm | [`notification-manager-react-native`](https://www.npmjs.com/package/notification-manager-react-native) | 1.0.2 | React Native TypeScript SDK |
| JS/TS | npm | [`notification-manager-protocol`](https://www.npmjs.com/package/notification-manager-protocol) | 1.0.1 | Shared protocol, parser, FCM mapper (TypeScript) |

## Features

| Feature | Flutter | React Native |
| --- | :---: | :---: |
| Local notifications (show / schedule / cancel) | ✅ | ✅ JS API + bridge contract |
| FCM push transport (token, onMessage, taps) | ✅ | ✅ JS transport |
| Custom in-app UI (8 built-in styles + theme) | ✅ | ✅ |
| Inbox (persist, paginate, mark read/delete, sync) | ✅ | ✅ |
| Navigation (queue, fallback, dedup, adapters) | ✅ | ✅ |
| Audio notifications (HTTPS stream, state) | ✅ | ✅ JS controller |
| Firebase In-App Messaging wrapper | ✅ | ✅ |
| Android native engine (Kotlin) | ✅ | 🚧 pending |
| iOS native engine (Swift + NSE template) | ✅ | 🚧 pending |

<p align="center">
  <img src="docs/assets/in-app-styles.gif" alt="Custom in-app notification styles animation" width="100%" />
</p>

## Before vs After: same features, 74% less code

<p align="center">
  <img src="docs/assets/comparison.png" alt="Without package vs with notification_manager_flutter" width="100%" />
</p>

Both sides below build the **exact same Flutter sample app**: FCM init + permission + token +
refresh, foreground notification, tap & cold-start navigation, local notification and inbox read.

| | ❌ Without package | ✅ With `notification_manager_flutter` |
| --- | --- | --- |
| **Dependencies** | **4 packages**<br/>`firebase_core`<br/>`firebase_messaging`<br/>`flutter_local_notifications`<br/>`shared_preferences` | **1 package**<br/>`notification_manager_flutter: ^1.0.4`<br/>_protocol, platform interface, native engines, FCM, FIAM and shared_preferences come transitively_ |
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
  notification_manager_flutter: ^1.0.4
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
| **[FCM Push Transport](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#push-notifications-fcm)** — Token, auto refresh, foreground messages, background & cold-start taps. | <img src="docs/assets/feature-push.png" alt="FCM Push Transport" width="100%" /> |
| **[Local Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#parse-and-show-a-local-notification)** — Show, schedule, cancel and pending list with Android channels. | <img src="docs/assets/feature-local.png" alt="Local Notifications" width="100%" /> |
| **[Custom In-App UI](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#custom-in-app-notifications)** — 8 built-in styles, queue, animations, theming and custom builders. | <img src="docs/assets/feature-in-app.png" alt="Custom In-App UI" width="100%" /> |
| **[Persistent Inbox](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#inbox)** — Unread counts, paging, read/delete and optional backend sync. | <img src="docs/assets/feature-inbox.png" alt="Persistent Inbox" width="100%" /> |
| **[Navigation & Deep Links](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#navigation)** — Navigator + GoRouter adapters, readiness queue, fallback routes and safe links. | <img src="docs/assets/feature-navigation.png" alt="Navigation & Deep Links" width="100%" /> |
| **[Audio Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#audio-notifications)** — HTTPS streaming player, lock-screen controls and playback state events. | <img src="docs/assets/feature-audio.png" alt="Audio Notifications" width="100%" /> |
| **[Unified Event Stream](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#events)** — 25+ canonical event names shared across Flutter, React Native, Kotlin and Swift. | <img src="docs/assets/feature-events.png" alt="Unified Event Stream" width="100%" /> |
| **[Firebase In-App Messaging](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#configuration-reference)** — Optional FIAM bridge with availability check and impression events. | <img src="docs/assets/feature-fiam.png" alt="Firebase In-App Messaging" width="100%" /> |
| **[Native Engines Bundled](https://pub.dev/packages/notification_manager_platform_interface)** — Android Kotlin engine + iOS Swift engine and Notification Service Extension template (~4,300 lines included). | <img src="docs/assets/feature-native.png" alt="Native Engines Bundled" width="100%" /> |
| **[One Shared Payload Schema](https://pub.dev/packages/notification_manager_protocol)** — Same JSON payload, validation and FCM mapping across Dart, TypeScript and your backend. | <img src="docs/assets/feature-protocol.png" alt="One Shared Payload Schema" width="100%" /> |

---

## Installation

### Flutter

```bash
flutter pub add notification_manager_flutter
# optional GoRouter adapter
flutter pub add notification_manager_go_router
```

```dart
import 'package:flutter/material.dart';
import 'package:notification_manager_flutter/notification_manager_flutter.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  await NotificationManager.instance.configure(
    const NotificationManagerConfig(
      appName: 'MyApp',
      firebaseEnabled: true,
      autoRequestPermission: true,
    ),
  );

  NotificationManager.instance.events.listen((event) {
    debugPrint('${event.name} ${event.attributes}');
  });

  final payload = NotifyPayloadParser.parse({
    'id': 'welcome_1',
    'type': NotificationManagerTypes.system,
    'title': 'Welcome 👋',
    'body': 'Thanks for installing Notification Manager',
  }).payload;

  if (payload != null) {
    await NotificationManager.instance.showLocalNotification(payload);
  }

  runApp(const MyApp());
}
```

### React Native

```bash
npm install notification-manager-react-native notification-manager-protocol
```

```tsx
import {
  NotificationManagerInAppHost,
  notificationManager,
} from 'notification-manager-react-native';

await notificationManager.configure({
  appName: 'MyApp',
  firebaseEnabled: true,
  autoRequestPermission: true,
});

notificationManager.on((event) => console.log(event.name, event.attributes));

// Root component:
<NotificationManagerInAppHost notificationManager={notificationManager}>
  <NavigationContainer>{/* your app */}</NavigationContainer>
</NotificationManagerInAppHost>;
```

Each package has its own README with detailed setup, API tables, examples, dependencies and
changelog:
[Flutter](packages/notification_manager_flutter/README.md) ·
[GoRouter](packages/notification_manager_go_router/README.md) ·
[Protocol](packages/notification_manager_protocol/README.md) ·
[Platform interface](packages/notification_manager_platform_interface/README.md) ·
[React Native](packages/notification_manager_react_native/README.md) ·
[Protocol JS](packages/notification_manager_protocol/js/README.md).

---

## Repository layout

```text
packages/
  notification_manager_protocol/            Shared spec: schemas, fixtures, Dart + TS impl
  notification_manager_platform_interface/  Federated platform interface + Kotlin/Swift engines
  notification_manager_flutter/              App-facing Flutter SDK (pub.dev)
  notification_manager_go_router/           Optional GoRouter adapter
  notification_manager_react_native/        React Native SDK (npm, TypeScript core)
docs/
  assets/                                   Banner, GIFs, feature cards + comparison graphic
  PUBLISHING.md                             Release / publish runbook
scripts/
  generate_assets.py                        Regenerates README banner + GIFs (Pillow)
  generate_feature_assets.py                Regenerates feature cards + comparison (headless Chrome)
```

## Development checks

```bash
# Dart packages (run per package)
dart pub get && dart test

# Flutter packages (run per package)
flutter pub get && flutter analyze && flutter test

# React Native package
cd packages/notification_manager_react_native
npm install && npm run typecheck && npm test && npm run lint && npm run build

# TypeScript protocol
cd packages/notification_manager_protocol/js
npm install && npm test
```

## Build & publish status

- Flutter `analyze` and unit tests pass across all Dart/Flutter packages.
- Android debug APK and iOS simulator builds pass.
- React Native TypeScript typecheck, ESLint, 97 Jest tests and build pass.
- Native React Native Kotlin/Swift modules and the RN demo app remain on the roadmap; the npm
  package ships the TypeScript core with a pluggable native bridge contract.
- Real FCM/APNs/FIAM delivery requires your own Firebase/Apple credentials, which are never
  committed to this repository.

## Author & open source

**Akash Kumar Prajapati** (project: **Notification Manager**)  
LinkedIn: https://www.linkedin.com/in/akash-kumar-prajapati/  
npm: https://www.npmjs.com/~akashkumar7313  
GitHub: https://github.com/akashkumar7313

Released under the **MIT License** — see [`LICENSE`](LICENSE). You are free to use, copy, modify,
merge, publish, distribute, sublicense, and/or sell copies, subject to the MIT license terms.
