# Changelog

All notable changes to `notification_manager_platform_interface` are documented here.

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
