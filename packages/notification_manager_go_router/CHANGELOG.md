# Changelog

All notable changes to `notification_manager_go_router` are documented here.

## 1.0.2 — 2026-12-28

### Changed

- Updated dependency from `notification_manager_sdk` to `notification_manager_flutter` (^1.0.2).

## 1.0.1 — 2026-12-28

### Changed

- Reformatted Dart sources to satisfy `dart format`; static analysis is now clean.

## 1.0.0 — 2026-12-28

### Added

- Initial release.
- `NotificationManagerGoRouterAdapter` implementing the Notification Manager navigation adapter
  contract with `GoRouter.go`.
- Route and deep-link to location conversion with query parameter preservation.
- Optional readiness `ValueListenable<bool>` for deferred routers.
- 7 unit tests covering navigation, readiness, deep links, custom scheme links and params.
