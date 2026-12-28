# Changelog

All notable changes to `notification_manager_protocol` are documented here.

## 1.0.1 — 2026-12-28

### Changed

- Reformatted Dart sources to satisfy `dart format`; static analysis is now clean.

## 1.0.0 — 2026-12-28

### Added

- Initial public release of the shared Notification Manager protocol v1.0.
- Dart implementation: `NotifyPayload`, `NotifyPayloadParser`, `NotifyFcmCodec`,
  `NotifyInboxItem`, navigation/action models, event names and reliability contract.
- TypeScript implementation mirrored in `js/` (`notification-manager-protocol` on npm).
- JSON Schema 2020-12 documents for payload, event and inbox item.
- 14 shared payload fixtures, 4 FCM fixtures and 34 Dart / 37 TypeScript tests.
