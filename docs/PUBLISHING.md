# Publishing Notification Manager

Release runbook for the Dart/Flutter packages on pub.dev and the TypeScript packages on npm.
All packages are MIT licensed and authored by **Akash Kumar Prajapati**.

## Published names

| Registry | Package | Directory | Publish order |
| --- | --- | --- | :---: |
| pub.dev | `notification_manager_protocol` | `packages/notification_manager_protocol` | 1 |
| pub.dev | `notification_manager_platform_interface` | `packages/notification_manager_platform_interface` | 2 |
| pub.dev | `notification_manager_flutter` | `packages/notification_manager_flutter` | 3 |
| pub.dev | `notification_manager_go_router` | `packages/notification_manager_go_router` | 4 |
| npm | `notification-manager-protocol` | `packages/notification_manager_protocol/js` | 1 |
| npm | `notification-manager-react-native` | `packages/notification_manager_react_native` | 2 |

`notification_manager` on pub.dev is owned by a different package, so the Flutter app-facing
package is published as `notification_manager_flutter`. `notification-manager` on npm is an
unpublished legacy name, so the RN package is published as `notification-manager-react-native`.

## One-time login

```bash
# npm (opens browser to authorize the CLI with the logged-in npm account)
npm login --auth-type=web
npm whoami

# pub.dev (publish opens a browser OAuth flow; or create a token at pub.dev)
dart pub publish --dry-run   # validation should pass before real publish
dart pub publish
```

## Pre-flight checks

```bash
# Flutter / Dart — run in each package directory
flutter pub get && flutter analyze && flutter test
# protocol (pure Dart)
dart pub get && dart test

# TypeScript protocol (npm publish order 1)
cd packages/notification_manager_protocol/js
npm install && npm test && npm pack --dry-run

# React Native (npm publish order 2)
cd packages/notification_manager_react_native
npm install && npm run typecheck && npm test && npm run lint && npm run build && npm pack --dry-run
```

`notification_manager_flutter` and `notification_manager_go_router` use hosted dependency constraints
in `pubspec.yaml` for publishing and local path overrides in `pubspec_overrides.yaml` for
development. Before the first publish, publish the protocol and platform interface packages first
so pub.dev can resolve the hosted constraints.

## Publishing to npm

```bash
# 1. Protocol
cd packages/notification_manager_protocol/js
npm publish --access public

# 2. React Native SDK (depends on notification-manager-protocol ^1.0.0)
cd ../../notification_manager_react_native
npm install   # refreshes lockfile now that the protocol is on the registry
npm test && npm publish --access public
```

## Publishing to pub.dev

```bash
# 1. Protocol
cd packages/notification_manager_protocol
dart pub publish --dry-run
dart pub publish

# 2. Platform interface + native engines
cd ../notification_manager_platform_interface
flutter pub publish --dry-run
flutter pub publish

# 3. Flutter SDK (wait until protocol + platform interface are indexed)
cd ../notification_manager_flutter
flutter pub publish --dry-run
flutter pub publish

# 4. GoRouter adapter
cd ../notification_manager_go_router
flutter pub publish --dry-run
flutter pub publish
```

## Versioning checklist

1. Bump `version` in the package's `pubspec.yaml` or `package.json`.
2. Add a dated section to that package's `CHANGELOG.md` describing what changed.
3. Update any cross-package constraints (`^1.0.0` → next compatible range if breaking).
4. Run tests/builds and `--dry-run` before publishing.
5. Publish in dependency order: protocol → platform interface / RN protocol → SDKs.
6. Tag the repository release after all packages are live.

## README assets

The banner, animated GIFs, feature cards and before/after comparison graphic live in
`docs/assets/` and are referenced through
`raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/...`
(SVG cards use `cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/...`
so pub.dev and npm receive the correct `image/svg+xml` content type).
Regenerate them with:

```bash
python3 scripts/generate_assets.py          # banner + animated GIFs (Pillow)
python3 scripts/generate_feature_svg.py     # feature cards + comparison (pure SVG)
```

Push the repository to `main` before publishing so the image URLs resolve for npm and pub.dev.
