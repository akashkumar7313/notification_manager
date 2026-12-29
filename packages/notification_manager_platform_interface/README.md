# notification_manager_platform_interface

<p>
  <a href="https://pub.dev/packages/notification_manager_platform_interface"><img src="https://img.shields.io/pub/v/notification_manager_platform_interface?style=flat-square&color=8B5CF6" alt="pub.dev version" /></a>
  <a href="https://pub.dev/packages/notification_manager_platform_interface/score"><img src="https://img.shields.io/pub/points/notification_manager_platform_interface?style=flat-square&color=22C55E" alt="pub.dev points" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

Federated platform interface, method/event channel codec, and bundled native engines for the
[`notification_manager_flutter`](https://pub.dev/packages/notification_manager_flutter) Flutter SDK.

> **Apps should depend on `notification_manager_flutter` instead of using this package directly.**
> It is split out so platform implementations can be swapped or tested independently.

## What's inside

- `NotificationManagerPlatform` — abstract platform contract with method-channel default.
- `MethodChannelNotificationManager` — codec for configuration, local notifications, scheduling,
  channels, badges, permissions, audio and native events.
- Android Kotlin engine (`android/`): notification display, channels, `AlarmManager` scheduling,
  boot/alarm/delete receivers, badge store, audio controller + media service.
- iOS Swift engine (`ios/`): notification delegate proxy, categories/actions, attachments, badge
  store, audio player, and a Notification Service Extension template
  (`ios/notification_manager_platform_interface/Sources/notification_manager_platform_interface/NotificationManagerNotificationService.swift`).

Platform requirements: Android `minSdk 24`, iOS 15.0+.

## Usage

Add the app-facing SDK:

```bash
flutter pub add notification_manager_flutter
```

If you are implementing a custom platform, extend `NotificationManagerPlatform` and set
`NotificationManagerPlatform.instance = MyPlatform();`.

## License

MIT © 2026 Akash Kumar Prajapati (Notification Manager). Built by
[Akash Kumar Prajapati](https://www.linkedin.com/in/akash-kumar-prajapati/).
See [LICENSE](LICENSE).
