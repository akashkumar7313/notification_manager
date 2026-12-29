# Changelog

All notable changes to `notification_manager_platform_interface` are documented here.

## 1.0.2 — 2026-12-29

### Changed

- Documentation: updated README links from the old `notification_manager_sdk` name to `notification_manager_flutter`.

## 1.0.1 — 2026-12-28

### Changed

- Reformatted Dart sources to satisfy `dart format`; static analysis is now clean.
- Moved the iOS Swift sources into `ios/notification_manager_platform_interface/Sources/notification_manager_platform_interface`
  and added `Package.swift` so the iOS plugin also builds with Swift Package Manager.

## 1.0.0 — 2026-12-28

### Added

- Initial release of the federated platform interface.
- Method/event channel codec for configuration, local notifications, scheduling, channels,
  badges, permissions, audio playback and native events.
- Pending-event buffer so events emitted before Dart listeners attach are not lost.
- Android Kotlin native engine (local notifications, channels, AlarmManager scheduling,
  boot/alarm/delete receivers, badge store, audio controller + media service).
- iOS Swift native engine (delegate proxy, categories/actions, attachments, badge store,
  AVPlayer audio controller) and `NotificationManagerNotificationService` NSE template.
- 12 unit tests.
