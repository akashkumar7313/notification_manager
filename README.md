# Notification Manager

Cross-platform notification SDK for Flutter and React Native. Local notifications, FCM push, custom in-app UI, inbox, navigation, events, and audio notifications — one payload, one pipeline.

## What it does

| Feature | Flutter | React Native |
|---|---|---|
| Local notifications (show / schedule / cancel) | ✅ | Planned |
| FCM push transport (token, onMessage, taps) | ✅ | Planned |
| Custom in-app UI (7 templates + theme) | ✅ | Planned |
| Inbox (persist, paginate, mark read/delete) | ✅ | Planned |
| Navigation (queue, fallback, dedup, adapters) | ✅ | Planned |
| Audio notifications (HTTPS stream, lock-screen controls) | ✅ (Dart controller) | Planned |
| Firebase In-App Messaging wrapper | ✅ | Planned |
| Android native engine (Kotlin) | ✅ | Planned |
| iOS native engine (Swift) | ✅ | Planned |

## Build status (Flutter)

- `flutter analyze` — **zero issues** across all packages
- `flutter test` — **44 tests pass** (platform interface 12, core 24, go_router 7)
- `flutter build apk --debug` — builds
- `flutter build ios --simulator --no-codesign` — builds

## Author & open source

**Akash Kumar Prajapati** (project: **Notification Manager**)  
Copyright: `Akash Kumar Prajapati (Notification Manager)`  
LinkedIn: https://www.linkedin.com/in/akash-kumar-prajapati/

This project is released under the **MIT License** — see [`LICENSE`](LICENSE). It is open source: you are free to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies, subject to the MIT license terms.

## Repository layout

```
packages/
  notification_manager_protocol/            Shared spec: JSON Schemas, fixtures, Dart + TS impl
  notification_manager_platform_interface/  Federated platform interface + native engines
  notification_manager/                     App-facing Flutter SDK
  notification_manager_go_router/           Optional GoRouter adapter
  notification_manager_react_native/        React Native SDK (`notification-manager`, TS core)
examples/
  flutter_demo/              Flutter demo app
docs/                        Guides (pending)
scripts/                     Bootstrap, test-all, payload validator (pending)
.github/workflows/           CI (pending)
```

## External configuration needed (not blocking core dev)

Real FCM/APNs/FIAM delivery requires Firebase credentials that are **not** in this repo:
- `google-services.json` (Android)
- `GoogleService-Info.plist` (iOS)
- APNs auth key + physical iPhone (for iOS push)

Without these, local notifications, custom in-app UI, inbox, navigation, events, scheduling, and audio all work gracefully.

## Next phases

1. React Native SDK (native Kotlin + Swift modules, demo app, Jest tests)
2. Audio native players end-to-end verification
3. Documentation set (`docs/`)
4. CI workflows + scripts (`scripts/`)
5. Independent QA audit (`QA_REPORT.md`)

See `PROJECT_STATUS.md` for the live module board and `ARCHITECTURE.md` for design details.
