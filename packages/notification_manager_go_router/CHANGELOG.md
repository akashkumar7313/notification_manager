# Changelog

All notable changes to `notification_manager_go_router` are documented here.

## 1.0.0 — 2026-12-28

### Added

- Initial release.
- `NotificationManagerGoRouterAdapter` implementing the Notification Manager navigation adapter
  contract with `GoRouter.go`.
- Route and deep-link to location conversion with query parameter preservation.
- Optional readiness `ValueListenable<bool>` for deferred routers.
- 7 unit tests covering navigation, readiness, deep links, custom scheme links and params.
