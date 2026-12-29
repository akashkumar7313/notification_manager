# Changelog

All notable changes to `notification_manager_flutter` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this package uses
[Semantic Versioning](https://semver.org/).

## 1.0.6 — 2026-12-29

### Changed

- Documentation: comparison graphic now uses the shared `notification_manager` naming (Flutter + React Native); README SVG links and gallery markup refreshed so images render reliably on both pub.dev and npm.

## 1.0.5 — 2026-12-29

### Changed

- Documentation: feature gallery and before/after comparison images are now pure SVG served via jsDelivr (`image/svg+xml`) so they render correctly on both pub.dev and npm.

## 1.0.4 — 2026-12-29

### Changed

- Documentation: added the "Before vs After" comparison (187 vs 83 lines, dependencies and one-time setup), feature preview gallery images, and clickable contents links to the README.

## 1.0.3 — 2026-12-28

### Fixed

- Suppressed `deprecated_member_use` on `package:flutter/material.dart` imports for compatibility with Flutter 3.50+/Dart 3.14 pub.dev analysis.

## 1.0.2 — 2026-12-28

### Changed

- Renamed package from `notification_manager_sdk` to `notification_manager_flutter` for consistent cross-platform naming (`notification_manager_flutter` / `notification-manager-react-native`).
- Updated imports/docs to use `package:notification_manager_flutter/notification_manager_flutter.dart`.

## 1.0.1 — 2026-12-28

### Changed

- Reformatted Dart sources to satisfy `dart format`; static analysis is now clean; fixed a lint in `normalizeNotificationManagerInAppStyle`.

## 1.0.0 — 2026-12-28

### Added

- Initial public release of the Flutter SDK.
- `NotificationManager` facade with one-time `configure()`, event bus, permission and local
  notification APIs (show, schedule, cancel, pending list, channels, badges).
- Shared protocol parsing, validation, FCM mapping and canonical event names.
- FCM push transport with token lifecycle, foreground messages, notification taps and
  cold-start opens; fail-soft behaviour when Firebase is not configured.
- Custom in-app notification UI with 8 built-in styles (`minimal`, `material`, `card`, `promo`,
  `image`, `fullscreen`, `chat`, `order`), theme, animations, queue and custom builders.
- Persisted inbox with read/unread state, pagination, delete/clear and optional backend sync.
- Navigation manager with adapters, readiness queue, fallback route and safe deep-link policy.
- Audio notification controller with HTTPS validation, playback controls and state stream.
- Firebase In-App Messaging wrapper.
- Companion packages: `notification_manager_protocol`,
  `notification_manager_platform_interface`, `notification_manager_go_router`.
- Android Kotlin engine and iOS Swift engine with Notification Service Extension template.
