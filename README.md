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

---

## Packages

| Platform | Registry | Package | Version | Description |
| --- | --- | --- | :---: | --- |
| Flutter | pub.dev | [`notification_manager_flutter`](https://pub.dev/packages/notification_manager_flutter) | 1.0.2 | Main Flutter SDK (install this) |
| Flutter | pub.dev | [`notification_manager_go_router`](https://pub.dev/packages/notification_manager_go_router) | 1.0.2 | GoRouter navigation adapter |
| Dart | pub.dev | [`notification_manager_protocol`](https://pub.dev/packages/notification_manager_protocol) | 1.0.1 | Shared protocol, parser, FCM mapper (Dart) |
| Flutter | pub.dev | [`notification_manager_platform_interface`](https://pub.dev/packages/notification_manager_platform_interface) | 1.0.1 | Method/event channel codec + Android/iOS engines |
| React Native | npm | [`notification-manager-react-native`](https://www.npmjs.com/package/notification-manager-react-native) | 1.0.1 | React Native TypeScript SDK |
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
  notification_manager_flutter/                 App-facing Flutter SDK (pub.dev)
  notification_manager_go_router/           Optional GoRouter adapter
  notification_manager_react_native/        React Native SDK (npm, TypeScript core)
docs/
  assets/                                   README banner + animated GIF previews
  PUBLISHING.md                             Release / publish runbook
scripts/
  generate_assets.py                        Regenerates README banner + GIFs (Pillow)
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
