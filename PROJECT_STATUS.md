# Notification Manager Project Status

> Live document. Updated as modules are completed and verified.

## Overall phase

Phase 1 (protocol) complete. Core SDK first (protocol → Flutter → RN → native engines → audio),
then demo apps, docs/CI, QA audit. Backend/dashboard are intentionally architecture-only.

## Module board

| Module | State | Evidence | Notes |
|---|---|---|---|
| Repository audit | Done | `REPOSITORY_AUDIT.md` | Empty repo confirmed; toolchain inventoried |
| Architecture | Done (baseline) | `ARCHITECTURE.md` | |
| Shared protocol (schema + Dart + TS + fixtures) | Done (unit-tested) | `packages/notification_manager_protocol`: Dart 34 tests, TS 37 tests, 14 payload + 4 FCM shared fixtures, 3 JSON Schemas | Native engines consume normalised payloads |
| Flutter platform interface | Done (unit-tested) | `packages/notification_manager_platform_interface`: 12 tests pass, analyze clean | Codec + pending-event buffer verified |
| Flutter core (config/events/inbox/navigation/push) | Done (unit-tested) | `packages/notification_manager_flutter`: 24 tests pass, analyze clean (zero issues) | Config, dedup, inbox, navigation, FIAM bridge, audio, in-app controller/host |
| Flutter go_router adapter | Done (unit-tested) | `packages/notification_manager_go_router`: 6 tests pass, analyze clean | go_router 18.x, route + deep_link + params |
| Flutter Android native engine (Kotlin) | Done (build-verified) | `packages/notification_manager_platform_interface/android/`: NotificationManagerPlugin, channels, local show/schedule/cancel, AlarmManager scheduling, Boot/Alarm/Delete receivers, badge store, audio controller + media service | Debug APK (`flutter build apk --debug`) builds |
| Flutter iOS native engine (Swift + NSE template) | Done (build-verified) | `packages/notification_manager_platform_interface/ios/Classes/`: NotificationManagerPlugin, delegate proxy, local/actions/categories/attachments, badge store, audio controller + player, NSE template | iOS simulator build (`flutter build ios --simulator --no-codesign`) passes |
| Flutter FIAM integration | Done (wired) | `packages/notification_manager_flutter/lib/src/push/fiam.dart` | Wrapper compiles; campaigns need Firebase project |
| Flutter custom in-app UI engine | Done (widgets) | `packages/notification_manager_flutter/lib/src/in_app/` | 7 styles + theme + controller + host |
| Flutter local scheduling + audio | Done (Dart) | `packages/notification_manager_flutter/lib/src/audio/` + local notification methods | Native audio engine pending |
| Flutter demo app | Done (build-verified) | `examples/flutter_demo/`: local, in-app styles, inbox, navigation, audio, badges, events | Debug APK builds; iOS simulator build passes |
| React Native core (TS) | Done (unit-tested) | `packages/notification_manager_react_native`: 97 Jest tests (6 suites), typecheck/lint/build clean | Core TS modules (src + lib), pluggable native bridge, Jest suite; depends on published `notification-manager-protocol` 1.0.1 |
| React Native Android native module | Pending | — | |
| React Native iOS native module | Pending | — | |
| React Native demo app | Pending | — | |
| Audio module (both SDKs, native media) | Pending | Native players pending | Dart controller done |
| Documentation set | Pending | — | |
| CI workflows + scripts | Pending | — | |
| Independent QA audit | Pending | — | `QA_REPORT.md` |
| Backend / dashboard | Architecture only | `backend/README.md`, `dashboard/README.md` | Not implemented by design in this phase |

## External blockers (user action needed)

| Blocker | What is needed | What still works without it |
|---|---|---|
| Firebase Android | `examples/flutter_demo/android/app/google-services.json` | Local notifications, custom UI, navigation, inbox, events, scheduling, audio |
| Firebase iOS | `GoogleService-Info.plist` in `examples/flutter_demo/ios/Runner` | Same as above |
| Real APNs push | Apple Developer team, APNs key, physical iPhone | iOS simulator builds/tests only |
| FIAM campaigns | Firebase project with Analytics + published campaign | Wrapper compiles; campaigns cannot appear |
| Minimum-OS test targets | API 24 emulator image, iOS 15 simulator runtime (none installed) | Build flags enforce minSdk 24 / iOS 15.0 |

## Next steps (immediate)

Flutter phase is complete: both native engines (Kotlin + Swift) are implemented
and build-verified; the demo builds as a debug APK and for the iOS simulator.
All Flutter unit tests pass (platform interface 12, core 25, go_router 7).

Pending work — pick the next focus:

1. **React Native SDK** — core TS modules (src + lib), 97 Jest tests (6 suites),
   typecheck/lint/build clean; dependency on published `notification-manager-protocol`.
   Remaining: Android + iOS native modules (Kotlin / Swift) and the React Native
   demo app.
2. **Audio module native players** — iOS `NotificationManagerAudioPlayer.swift` done; verify
   Android `NotificationManagerAudioController.kt` builds and end-to-end audio works.
3. **Documentation set** — `docs/` is empty; need guides (Android setup, iOS setup,
   local notifications, in-app UI, events, audio, FIAM, compatibility, security).
4. **CI workflows + scripts** — `.github/workflows/` exists but needs fleshing out;
   `scripts/` is empty (bootstrap, test-all, send-test-push, payload validator).
5. **Independent QA audit** — `QA_REPORT.md`, `IMPLEMENTATION_STATUS.md`, final
   report table with honest statuses.
6. **Backend / dashboard** — architecture only (intentional, not in this phase).
