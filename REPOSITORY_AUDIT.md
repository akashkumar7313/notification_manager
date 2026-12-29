# Repository Audit

Date: 2026-12-28
Repository: `/Users/singsys/Desktop/NOTIFICATION_MANAGER`
Auditor: initial engineering pass (Phase 1)

## 1. Repository state before work

| Check | Result |
|---|---|
| Files present | **None.** Directory was empty (no `.git`, no source, no docs). |
| Existing user code | None, therefore nothing to preserve or overwrite. |
| Git repository | Initialised during this pass (`git init`). No remote configured. |
| Credentials in repo | None present. No Firebase project files (`google-services.json`, `GoogleService-Info.plist`, APNs keys) were provided. |

Because the repository was empty, every file in this project is new work created from the
requirements in the master prompt. No prior "27/27 complete" claim could be verified; the
completion state is tracked honestly in `IMPLEMENTATION_STATUS.md` and `PROJECT_STATUS.md`.

## 2. Workstation / toolchain inventory

| Tool | Version | Notes |
|---|---|---|
| macOS | 26.7.3 (build 25G342), x86_64 | Intel Mac; Flutter warns Intel support is being deprecated |
| Flutter | 3.47.5 (stable, 2026-09-17) | Dart 3.13.4 |
| Node.js / npm | 24.11.1 / 11.6.2 | Satisfies RN 0.89 engine requirement |
| Java | OpenJDK 21.0.12 (Homebrew) | Used by Gradle |
| Android SDK | platforms 31, 33, 34, 35, 36, 37.0; build-tools 37.0.0 | `ANDROID_HOME=/Users/singsys/Library/Android/sdk` |
| Android emulator | AVD `Pixel_8` | Not used for primary evidence |
| Android device | RMX3933 (wireless ADB), **Android 16 / API 36**, arm64 | Real physical device available for integration tests |
| Xcode | 26.5 (17F42) | iOS 26.0 / 26.1 / 26.3 simulators available |
| CocoaPods | 1.16.2 | |
| Ruby | 4.0.2 | |
| Firebase CLI | 14.24.1 | Installed, **not logged in / no project supplied** |
| Physical iPhone | Not attached / not reachable | Wireless devices listed by `flutter doctor` could not be reached; no physical iOS device testing possible in this environment |

## 3. External configuration that is missing

These items are **not** in the repository and cannot be invented:

| Item | Purpose | Impact if absent |
|---|---|---|
| Firebase project + `google-services.json` (Android) | FCM, FIAM | FCM token, real push, FIAM campaign delivery cannot be exercised on Android |
| `GoogleService-Info.plist` (iOS) | FCM, FIAM | Same on iOS |
| APNs authentication key (.p8) uploaded to Firebase + Push Notifications capability + provisioning profile | APNs delivery on physical iPhone | Real iOS push cannot be tested (simulators do not receive APNs) |
| Physical iPhone | APNs end-to-end | Untestable in this environment |
| Firebase service account JSON (server only) | Sending test pushes via Admin SDK | Test-push script cannot send; script reads credentials from env var, never from repo |

The SDKs are therefore designed to **degrade gracefully**: when Firebase is unconfigured,
local notifications, custom in-app UI, navigation, inbox, analytics events, scheduling and
audio still work, and a `notification_delivery_error` event (stage `firebase_init`) is
emitted instead of crashing.

## 4. Dependency audit (verified against registries on 2026-12-28)

### Flutter / Dart (pub.dev)

| Package | Latest verified | Constraint used | Min Dart / Flutter | Purpose |
|---|---|---|---|---|
| firebase_core | 5.3.0 | ^5.3.0 | Dart ^3.12, Flutter >=3.44 | Firebase bootstrap |
| firebase_messaging | 17.2.0 | ^17.2.0 | Dart ^3.12, Flutter >=3.44 | FCM |
| firebase_in_app_messaging | 0.10.3 | ^0.10.3 | Dart ^3.12, Flutter >=3.44 | FIAM (has real event streams + custom display mode) |
| shared_preferences | 2.5.6 | ^2.5.6 | Dart ^3.11, Flutter >=3.41 | Inbox persistence |
| path_provider | 2.1.7 | ^2.1.7 | Dart ^3.13, Flutter >=3.47 | Cache/temp paths for images |
| http | 1.7.0 | ^1.7.0 | Dart ^3.5 | Image download fallback |
| plugin_platform_interface | 2.1.8 | ^2.1.8 | Dart >=3.0 | Federated plugin interface |
| go_router | 18.2.1 | ^18.2.1 (adapter package only) | Dart ^3.12, Flutter >=3.44 | GoRouter adapter |
| flutter_lints | 6.0.0 | ^6.0.0 (dev) | Dart ^3.8 | Lints |

`flutter_local_notifications` (23.2.0) was evaluated. Decision: **not adopted**. Notification Manager ships
its own Kotlin/Swift notification engine (required by the brief and needed for a single
consistent payload → display → tap → navigation pipeline on both Flutter and React Native).
Using both would register two notification delegates/receivers and force Android core-library
desugaring on every consumer. Rationale and trade-offs are recorded in `ARCHITECTURE.md`.

Minimum Dart/Flutter required by the dependency set: **Dart >= 3.13, Flutter >= 3.47**.
(Older Flutter 3.44 satisfies Firebase but not `path_provider` 2.1.7.)

### React Native (npm, verified)

| Package | Latest verified | Planned use |
|---|---|---|
| notification-manager-protocol | 1.0.1 | Shared payload parsing (Dart/TS), used by all SDKs |
| notification-manager-react-native | 1.0.4 | React Native SDK core (TS): config, events, inbox, navigation, push, local notifications, in-app UI, audio state |
| react-native | 0.89.1 | peer `>=0.78`; New Architecture required by RNFirebase 27 |
| react | 19.3.1 (template uses 19.3.0) | peer |
| @react-native-firebase/app / messaging / in-app-messaging / analytics | 27.2.0 | FCM + FIAM (+ analytics peer required by FIAM) |
| @react-native-async-storage/async-storage | 3.2.1 | Inbox persistence |
| @notifee/react-native | 9.1.8 | Optional adapter (separate subpath export) |
| @react-navigation/native / native-stack | 7.5.5 / 7.22.0 | Optional adapter + demo only |
| react-native-screens / react-native-safe-area-context | 4.31.0 / 5.11.1 | Demo navigation stack |
| typescript | template uses ^6.0.3 (latest is 7.1.2) | Pin to template-supported ^6.0.3 |
| jest / react-test-renderer | template uses ^29.6.3 / 19.3.0 | Pin to RN template for compatibility |
| @testing-library/react-native | 14.1.1 | Component tests (peer react >=19, RN >=0.78) |

Verified RNFirebase 27 API facts (read from installed `dist/` typings):
- Modular functions: `getMessaging`, `getToken`, `onTokenRefresh`, `register`/`onRegistered` (Installation ID mode, opt-in), `onMessage`, `onNotificationOpenedApp`, `setBackgroundMessageHandler`, `getInitialNotification`, `requestPermission`, `hasPermission`, `getAPNSToken`, `subscribeToTopic`.
- FCM token APIs are **deprecated** in favour of Installation ID registration but remain functional while Installation ID mode is off (default). Notification Manager uses tokens by default and documents the migration path.
- FIAM modular API exposes only `getInAppMessaging`, `setMessagesDisplaySuppressed`, `isMessagesDisplaySuppressed`, `setAutomaticDataCollectionEnabled`, `isAutomaticDataCollectionEnabled`, `triggerEvent`. **No impression/click/dismiss event API exists in the RN FIAM wrapper**; those metrics stay inside Firebase Analytics / the Firebase console. Notification Manager documents this and does not fabricate event hooks.

## 5. Gaps and risks identified

1. **No Firebase credentials** → end-to-end FCM/APNs/FIAM delivery is blocked externally (not by code).
2. **No physical iPhone** → iOS APNs delivery and Notification Service Extension behaviour remain manual, external test items.
3. **Intel Mac** → Flutter warns future releases will drop Intel; currently functional.
4. **Android 7 (API 24) / iOS 15 minimum OS targets**: neither an API 24 device/emulator image nor an iOS 15 simulator runtime is installed on this workstation. Minimum-OS verification will be limited to build configuration/lint checks (`minSdk 24`, `IPHONEOS_DEPLOYMENT_TARGET 15.0`) unless such targets are provisioned; this is reported honestly in `COMPATIBILITY.md`.
5. **iOS 27 / Android 17 are not released/tested OS versions on this workstation** (latest available here: Android 16 / API 36 device, Android 17 preview SDK platform, iOS 26.x simulators). No maximum OS version is hard-coded.
