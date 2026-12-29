# Changelog

All notable changes to `notification-manager-react-native` are documented here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this package uses
[Semantic Versioning](https://semver.org/).


## 1.0.4 — 2026-12-29

### Changed

- Documentation: comparison graphic now uses the generic `notification_manager` naming (Flutter + React Native) instead of `notification_manager_flutter`; feature gallery uses Markdown images with cache-busted SVG URLs so all previews render on npm and pub.dev.

## 1.0.3 — 2026-12-29

### Changed

- Documentation: feature gallery and comparison images are now pure SVG served via jsDelivr so they render on npm and pub.dev.

## 1.0.2 — 2026-12-29

### Changed

- Documentation: added the "Why this package" comparison, feature preview gallery and clickable contents links to the README; fixed the Flutter SDK link to `notification_manager_flutter`.

## 1.0.1 — 2026-12-28

### Changed

- Version bump to 1.0.1 to match the Notification Manager Dart packages.

## 1.0.0 — 2026-12-28

### Added

- Initial public release of the React Native TypeScript SDK.
- Shared payload parsing, validation and FCM mapping via `notification-manager-protocol`.
- `NotificationManager` facade with configuration, events, permissions, local notifications,
  scheduling, channels, badges, inbox, navigation, in-app controller, FIAM and audio controller.
- Optional Firebase Messaging transport, FIAM backend, AsyncStorage inbox store and React
  Navigation adapter.
- React `NotificationManagerInAppHost` and `useNotificationManagerInApp` hook with built-in
  style variants, theming and custom renderers.
- Pluggable native bridge contract (`ReactNativeNativeBridge`, `InMemoryNativeBridge`).
- 97 Jest tests covering core, push, inbox, navigation, audio and UI.
- Strict TypeScript build (`lib/`) with bundled declarations.
