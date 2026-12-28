# Changelog

All notable changes to `notification-manager-protocol` are documented here.

## 1.0.1 — 2026-12-28

### Changed

- Version bump to 1.0.1 to match `notification_manager_protocol` 1.0.1.

## 1.0.0 — 2026-12-28

### Added

- Initial public release of the TypeScript implementation of Notification Manager protocol v1.0.
- `parsePayload`, `effectiveStyle`, `toFcmMessage`, `payloadFromFcm`, `makeNavigation`,
  `isPayloadExpired`, URL/route validators, event names/reliability, inbox helpers and constants.
- CommonJS build with TypeScript declarations (`dist/`) and 37 passing tests.
- Lock-step parity with the Dart package `notification_manager_protocol`.
