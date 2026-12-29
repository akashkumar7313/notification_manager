# Notification Manager Development Plan

This plan follows the requested workflow. Per the latest direction: **core SDK first**
(protocol → Flutter → React Native → Android/iOS native), each module built, tested and fixed
before moving on; **backend and dashboard are architecture-only in this phase**.

## Ground rules adopted

- No feature is reported complete without a command that proves it (test output, build log,
  device run). Real Firebase delivery is only claimed once it has been observed on a device.
- Unverifiable items (APNs end-to-end, FCM with a real project, FIAM campaigns) are marked
  **BLOCKED BY EXTERNAL CONFIGURATION** with an exact checklist for the user.
- No secrets in the repository. Server credentials are read from environment variables only.
- OS limits are documented rather than papered over (force-stop, iOS force-quit, background
  execution, FIAM template constraints, APNs payload limits, etc.).

## Phase 0 – Repository audit and architecture (this pass)

1. Inspect repository and toolchain. → `REPOSITORY_AUDIT.md`
2. Write plan, architecture, initial status. → `DEVELOPMENT_PLAN.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md`
3. Create monorepo skeleton, git repository, shared scripts.

## Phase 1 – Shared protocol (`packages/notification_manager_protocol`)

- JSON Schema (payload v1.0, event envelope v1.0).
- Dart implementation: models, strict/safe parser with warnings + errors, FCM mapping,
  event names/reliability registry, navigation target model, inbox item model.
- TypeScript implementation (`packages/notification_manager_protocol/js`) with the same behaviour.
- Shared JSON fixtures used by Dart tests, TS tests, and native tests (Kotlin/JUnit, Swift/XCTest or equivalent).
- Exit criteria: `dart test` and `npm test` green on identical fixtures; both parsers produce
  the same normalised output for every fixture (cross-language conformance test).

## Phase 2 – Flutter SDK foundation

Packages:
- `notification_manager_platform_interface` – federated platform interface + method/event channel codec.
- `notification_manager_flutter` – facade, config, events, push engine, inbox, navigation, local notifications.
- `notification_manager_go_router` – optional GoRouter adapter.

Steps:
1. Config + event bus + dedup helpers (unit tested).
2. Inbox (store abstraction, SharedPreferences store, pagination, retention, sync interface) (unit tested).
3. Navigation engine (queue, readiness, fallback, dedup) + Navigator adapter (unit tested).
4. Push engine with injectable messaging adapter (unit tested, no Firebase needed).
5. Background isolate handler (unit tested with fake platform).
6. Exit criteria: `flutter analyze`, `dart format --set-exit-if-changed`, `flutter test` green.

## Phase 3 – Flutter native engines

Android (Kotlin):
- Payload parser, channel manager, notification builder (image, actions, groups, priority,
  sound/vibration, dedup), tap/action/dismiss receivers, cold-start capture, permission flow,
  scheduling (AlarmManager + boot restore), audio service (MediaPlayer + MediaSession +
  foreground service).
- Native unit tests (JUnit) for parser, channel mapping, dedup/id derivation.

iOS (Swift):
- Notification-center delegate proxy safe to combine with FlutterFire 17.2, payload parser,
  local notification scheduler (attachments, dynamic categories, dedup), permission/badge,
  cold-start buffering, scheduling, audio player (AVPlayer + Now Playing + remote commands),
  Notification Service Extension template.

Exit criteria: Flutter example app builds for Android (`flutter build apk --debug`) and iOS
simulator (`flutter build ios --simulator --no-codesign`).

## Phase 4 – Flutter push, FIAM and custom in-app UI

- Firebase push wiring: token, refresh, onMessage, onMessageOpenedApp, getInitialMessage,
  foreground display decisions (custom UI vs local system notification), data-only background
  handling, permission mapping, graceful Firebase-unconfigured mode.
- FIAM: suppression, triggerEvent, automatic data collection, lifecycle streams →
  Notification Manager events, optional custom display mode routing into the Notification Manager in-app host.
- Custom In-App UI engine: host + controller + queue + async-safe overlay, all seven templates
  (minimal banner, material banner, promotional popup, image popup, full-screen popup, chat
  notification, order notification), custom builder hook, theme/light/dark, animations,
  positions, durations, dismiss behaviours, accessibility.
- Widget tests for every template, controller queue behaviour, auto-dismiss timer tests.

## Phase 5 – Flutter demo app and device verification

- `examples/flutter_demo` with screens: Home (local/system notification triggers), Order
  details, Chat, Inbox, UI gallery, Events log, Settings; Navigator + GoRouter usage; real
  Firebase bootstrap when `google-services.json` / `GoogleService-Info.plist` exist, graceful
  banner when not.
- Unit + widget + integration tests. Run integration test on physical Android device
  (RMX3933, Android 16) and iOS simulator. Build Android APK; install and exercise on device.
- Honest report of what could/couldn't be verified without Firebase credentials.

## Phase 6 – React Native SDK

- TypeScript (strict) modules mirroring Flutter naming and semantics: client, config, events,
  inbox (+ sync interface), navigation engine, React Navigation adapter, push adapter over
  RNFirebase 27 modular API, FIAM wrapper, audio manager, background handler.
- Native module: Kotlin engine + Swift engine (same feature set as Flutter native minus
  Flutter-specific glue) exposed through a legacy-compatible native module that works under
  RN 0.89 New Architecture (interop layer) — verified by building and running the demo.
- Optional subpath exports: `notification-manager/notifee`, `notification-manager/react-navigation`.
- Jest unit tests with native module mocks; component tests with @testing-library/react-native;
  TypeScript check; ESLint.

## Phase 7 – React Native demo app and device verification

- `examples/react_native_demo` (RN 0.89.1, New Architecture, React Navigation native stack,
  RNFirebase 27, AsyncStorage). Same screens as Flutter demo.
- Jest, tsc, lint; Metro bundle; `assembleDebug`; install on RMX3933 and exercise; iOS
  simulator build via `xcodebuild`/`react-native run-ios` if CocoaPods/Firebase build succeeds
  in the environment (reported honestly).

## Phase 8 – Audio notification module (both SDKs)

- Native: Android `NotificationManagerAudioService` (foreground service, MediaPlayer, MediaSession,
  MediaStyle notification, audio focus, noisy handling, queue next/prev, artwork cache);
  iOS `NotificationManagerAudioPlayer` (AVPlayer, AVAudioSession, Now Playing, remote command center,
  interruptions, queue, artwork cache).
- Dart/TS APIs: `playAudioNotification`, `pauseAudio`, `resumeAudio`, `stopAudio`,
  `seekAudio`, `getPlaybackState`, state stream/events. HTTPS-only URL validation.
- Custom sounds for system notifications: Android channel/resource sound, iOS bundled sound
  with graceful fallback.
- Tests: validation/state/error unit tests; on-device smoke test with a public sample audio
  URL where network allows; interruption/lock-screen behaviour listed as manual tests.

## Phase 9 – Documentation, CI, scripts, release prep

- Root docs: README, COMPATIBILITY, SECURITY, CONTRIBUTING, CHANGELOG, LICENSE, `.env.example`.
- `/docs`: all requested guides with honest limitations + FCM payload mapping + test push
  instructions + Firebase/Apple configuration steps.
- `.github/workflows`: protocol, Flutter (format, analyze, test, Android debug build, iOS
  simulator build), React Native (lint, tsc, jest, Android build, iOS simulator build),
  metadata/version validation. No publish jobs.
- `scripts/`: bootstrap, test-all, send-test-push (Admin SDK, env-var credentials),
  payload validation CLI.
- `backend/` + `dashboard/`: architecture only (README + API/data model design), clearly
  labelled not implemented.
- Release checklist, publishing instructions (not executed).

## Phase 10 – Independent QA audit and final report

- Re-run every automated check; record exact commands + outputs in `TEST_REPORT.md`.
- Audit for TODOs/placeholders, security issues, hard-coded secrets, fake implementations.
- Produce `QA_REPORT.md`, `IMPLEMENTATION_STATUS.md`, `PROJECT_STATUS.md`, final report table
  with honest statuses and remaining manual tests for the user.

## External inputs required from the user (not blocking core development)

1. Firebase project + `google-services.json` for `com.notificationmanager.demo` and
   `GoogleService-Info.plist` for the iOS bundle ID.
2. Apple Developer team / APNs key uploaded to Firebase; physical iPhone for APNs checks.
3. Firebase service account JSON kept in an env var for `scripts/send-test-push.mjs`.
4. Optional: API 24 emulator image + iOS 15 simulator runtime for minimum-OS verification.
