<p align="center">
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/banner.gif" alt="Notification Manager React Native SDK banner" width="100%" />
</p>

<h1 align="center">notification-manager-react-native</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/notification-manager-react-native"><img src="https://img.shields.io/npm/v/notification-manager-react-native?style=flat-square&color=CB3837" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-react-native"><img src="https://img.shields.io/npm/dm/notification-manager-react-native?style=flat-square&color=22C55E" alt="npm downloads" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-react-native"><img src="https://img.shields.io/npm/l/notification-manager-react-native?style=flat-square&color=blue" alt="license" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-react-native"><img src="https://img.shields.io/badge/React%20Native-%3E%3D0.72-61DAFB?style=flat-square&logo=react" alt="React Native" /></a>
  <a href="https://www.linkedin.com/in/akash-kumar-prajapati/"><img src="https://img.shields.io/badge/author-Akash%20Kumar%20Prajapati-0A66C2?style=flat-square&logo=linkedin" alt="Author" /></a>
</p>

<p align="center">
  <b>One payload. One pipeline.</b><br/>
  Universal notification SDK for React Native: shared protocol parsing, push mapping, local notifications, custom in-app UI, inbox, navigation, events, FIAM and audio state management.
</p>

---

## Contents

- [Features](#features)
- [Why this package](#why-this-package)
- [Feature gallery](#feature-gallery)
- [Installation](#installation)
- [Quick start](#quick-start)

---

## Features

- **Shared protocol** — parses, validates and normalises notifications with the same rules as
  Flutter and the backend (`notification-manager-protocol`).
- **FCM push transport** — optional `@react-native-firebase/messaging` integration with token
  refresh, foreground messages, taps and cold-start opens.
- **Local notifications** — show, schedule, cancel, pending list, channels and badges through a
  pluggable native bridge contract.
- **Custom in-app UI** — React component host, 8 style variants, theme, queue, animations,
  custom renderers.
- **Inbox** — persisted store (AsyncStorage optional), read/unread, paging, delete, optional
  two-way backend sync.
- **Navigation** — adapter contract with a built-in React Navigation adapter, readiness queue,
  fallback route and safe deep-link handling.
- **Audio notifications** — validated play/pause/resume/seek/stop state controller.
- **Firebase In-App Messaging wrapper** — optional `@react-native-firebase/in-app-messaging`.
- **TypeScript** — strict types and declarations bundled.

### Peer requirements

- `react >= 18.2.0`
- `react-native >= 0.72.0`
- Optional: `@react-native-firebase/app`, `@react-native-firebase/messaging`,
  `@react-native-firebase/in-app-messaging`, `@react-native-async-storage/async-storage`,
  `@react-navigation/native`

> **Native bridge note:** JS calls go through the `NotificationManagerNative` bridge contract.
> The package ships the TypeScript core and `ReactNativeNativeBridge`; the Android/iOS native
> modules are tracked separately in the repository roadmap. Until they are linked, calls fail
> soft and emit `notification_delivery_error` events instead of crashing. You can inject a custom
> `bridge` via `new NotificationManager({ bridge })`.

---

## Why this package

| | ❌ Build it yourself | ✅ With `notification-manager-react-native` |
| --- | --- | --- |
| Dependencies | Firebase + AsyncStorage + navigation + notification libs, wired manually | `notification-manager-react-native` + `notification-manager-protocol` (optional integrations documented below) |
| Payload parsing & validation | Manual per platform | Shared `notification-manager-protocol` schema with Dart/backend parity |
| Push, local, in-app UI, inbox, navigation, audio, FIAM | Glue code across modules | One configured facade + `NotificationManagerInAppHost` |
| In-app styles | Custom UI | 8 built-in style variants, theming, queue and custom renderers |

The same before/after comparison with exact code and line counts for Flutter is in the
[repository README](https://github.com/akashkumar7313/notification_manager#before-vs-after-same-features-74-less-code) —
React Native mirrors the same API pipeline.

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/comparison.svg" alt="Before vs after: one package, less glue code" width="100%" />
</p>

## Feature gallery

Every feature ships in the SDK with a clean API — previews below show the actual UI and capability of each module.

| Feature | Preview |
| --- | --- |
| **[FCM Push Transport](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#push-notifications-fcm)** — Token, auto refresh, foreground messages, background & cold-start taps. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-push.svg" alt="FCM Push Transport" width="100%" /> |
| **[Local Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#parse-and-show-a-local-notification)** — Show, schedule, cancel and pending list with Android channels. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-local.svg" alt="Local Notifications" width="100%" /> |
| **[Custom In-App UI](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#custom-in-app-notifications)** — 8 built-in styles, queue, animations, theming and custom builders. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-in-app.svg" alt="Custom In-App UI" width="100%" /> |
| **[Persistent Inbox](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#inbox)** — Unread counts, paging, read/delete and optional backend sync. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-inbox.svg" alt="Persistent Inbox" width="100%" /> |
| **[Navigation & Deep Links](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#navigation)** — Navigator + GoRouter adapters, readiness queue, fallback routes and safe links. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-navigation.svg" alt="Navigation & Deep Links" width="100%" /> |
| **[Audio Notifications](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#audio-notifications)** — HTTPS streaming player, lock-screen controls and playback state events. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-audio.svg" alt="Audio Notifications" width="100%" /> |
| **[Unified Event Stream](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#events)** — 25+ canonical event names shared across Flutter, React Native, Kotlin and Swift. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-events.svg" alt="Unified Event Stream" width="100%" /> |
| **[Firebase In-App Messaging](https://github.com/akashkumar7313/notification_manager/blob/main/packages/notification_manager_flutter/README.md#configuration-reference)** — Optional FIAM bridge with availability check and impression events. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-fiam.svg" alt="Firebase In-App Messaging" width="100%" /> |
| **[Native Engines Bundled](https://pub.dev/packages/notification_manager_platform_interface)** — Android Kotlin engine + iOS Swift engine and Notification Service Extension template (~4,300 lines included). | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-native.svg" alt="Native Engines Bundled" width="100%" /> |
| **[One Shared Payload Schema](https://pub.dev/packages/notification_manager_protocol)** — Same JSON payload, validation and FCM mapping across Dart, TypeScript and your backend. | <img src="https://cdn.jsdelivr.net/gh/akashkumar7313/notification_manager@main/docs/assets/feature-protocol.svg" alt="One Shared Payload Schema" width="100%" /> |

---

## Installation

```bash
npm install notification-manager-react-native notification-manager-protocol
# or
yarn add notification-manager-react-native notification-manager-protocol
# or
pnpm add notification-manager-react-native notification-manager-protocol
```

Optional integrations:

```bash
# Firebase Cloud Messaging + FIAM
npm install @react-native-firebase/app @react-native-firebase/messaging @react-native-firebase/in-app-messaging

# Persisted inbox (otherwise an in-memory store is used)
npm install @react-native-async-storage/async-storage

# React Navigation adapter
npm install @react-navigation/native
```

### Dependencies

| Package | Version | Required | Purpose |
| --- | --- | :---: | --- |
| `notification-manager-protocol` | `^1.0.0` | ✅ | Payload parsing, validation, FCM mapping, events |
| `react` | `>=18.2.0` | peer | UI host + React primitives |
| `react-native` | `>=0.72.0` | peer | Native bridge, `NativeEventEmitter`, UI components |
| `@react-native-firebase/messaging` | `^23` (tested line) | optional | Remote push transport |
| `@react-native-firebase/in-app-messaging` | matched to app | optional | FIAM bridge |
| `@react-native-async-storage/async-storage` | `^2` | optional | Inbox persistence |
| `@react-navigation/native` | `^7` | optional | Navigation adapter |

---

## Quick start

```tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  NotificationManagerInAppHost,
  NotificationManagerEventNames,
  notificationManager,
} from 'notification-manager-react-native';

export default function App() {
  React.useEffect(() => {
    void (async () => {
      await notificationManager.configure({
        appName: 'MyApp',
        firebaseEnabled: true, // local features still work if Firebase is not configured
        autoRequestPermission: true,
        showSystemNotificationInForeground: false,
        inApp: {
          enabled: true,
          defaultPosition: 'top',
          defaultDurationMs: 5000,
        },
        inbox: { enabled: true, maxItems: 200 },
      });

      const status = await notificationManager.requestPermission();
      console.log('permission', status);
      console.log('device token', notificationManager.deviceToken);

      notificationManager.on((event) => {
        if (event.name === NotificationManagerEventNames.notificationClicked) {
          console.log('tapped', event.attributes);
        }
      });
    })();
  }, []);

  return (
    <NotificationManagerInAppHost notificationManager={notificationManager}>
      <NavigationContainer>{/* your navigator */}</NavigationContainer>
    </NotificationManagerInAppHost>
  );
}
```

### Parse and show a local notification

```ts
import { parsePayload } from 'notification-manager-protocol';
import { notificationManager } from 'notification-manager-react-native';

const { payload } = parsePayload({
  id: 'welcome_1',
  type: 'system',
  title: 'Welcome 👋',
  body: 'Thanks for installing Notification Manager',
  data: { screen: 'home' },
});

if (payload) {
  const result = await notificationManager.showLocalNotification(payload);
  console.log(result.displayed, result.notificationId);
}
```

### Schedule and cancel

```ts
if (payload) {
  await notificationManager.scheduleLocalNotification(
    payload,
    Date.now() + 5 * 60 * 1000,
  );

  const pending = await notificationManager.getPendingLocalNotifications();
  await notificationManager.cancelLocalNotification(payload.id);
  await notificationManager.cancelAllLocalNotifications();
}
```

### Inbox

```ts
const inbox = notificationManager.inbox;
await inbox.load();

console.log(inbox.unreadCount, inbox.length);
const page = inbox.query({ unreadOnly: true, page: 0, pageSize: 20 });
await inbox.markRead('welcome_1');
await inbox.markAllRead();
await inbox.remove('welcome_1');
await inbox.clear();
```

### Navigation with React Navigation

```ts
import {
  NotificationManagerReactNavigationAdapter,
} from 'notification-manager-react-native';

const navigationRef = createNavigationContainerRef();
notificationManager.addNavigationAdapter(
  new NotificationManagerReactNavigationAdapter(navigationRef),
);
```

Targets arriving before the navigator is ready are queued; configure
`navigation: { fallbackRoute: '/home', maxPending: 10 }` in `configure()`.

### Audio notifications

```ts
await notificationManager.audio.playAudioNotification({
  id: 'audio_1',
  url: 'https://example.com/notification.mp3',
  title: 'New order',
  artist: 'MyApp',
});

await notificationManager.audio.pause();
await notificationManager.audio.resume();
await notificationManager.audio.seek(15_000);
await notificationManager.audio.stop();
```

### In-app UI preview

<p align="center">
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/in-app-styles.gif" alt="Animated preview of in-app notification styles" width="100%" />
</p>

Use the built-in `NotificationManagerInAppHost`, or pass `renderMessage` / `renderImage` /
`renderIcon` to replace the default UI. Theme any color, radius, font and spacing through
`inApp.theme`.

---

## Public API

| Export | Description |
| --- | --- |
| `notificationManager` / `NotificationManager.shared` | Shared SDK instance |
| `new NotificationManager(options?)` | Custom instance with injectable `bridge`, `transport`, `inboxStore`, `clock` |
| `NotificationManagerInAppHost` | Root React component for custom in-app notifications |
| `useNotificationManagerInApp` | Hook to read the active in-app snapshot |
| `NotificationManagerReactNavigationAdapter` | Adapter for React Navigation |
| `NotificationManagerEventBus` | Event stream/history |
| `NotificationManagerInboxManager` | Inbox operations and optional sync |
| `NotificationManagerAudioController` | Audio playback state and controls |
| `FirebaseMessagingTransport`, `FirebaseFIAMBackend` | Optional Firebase transports |
| `ReactNativeNativeBridge`, `InMemoryNativeBridge` | Native bridge implementations |
| `parsePayload`, `toFcmMessage`, `payloadFromFcm` (re-exported by protocol) | Protocol helpers |

### Configuration options

| Option | Default | Description |
| --- | --- | --- |
| `appName` | `'Notification Manager'` | App label used by native config |
| `firebaseEnabled` | `true` | Attach FCM/FIAM transport when configured |
| `autoRequestPermission` | `false` | Request permission after configure |
| `allowInsecureUrls` | `false` | Allow `http://` images, links and audio |
| `allowedLinkSchemes` | `[]` | Extra accepted deep-link schemes |
| `defaultChannelId` | `notification_manager_default` | Android default channel |
| `channels` | `[]` | Android channels created at configure |
| `dedupWindowMs` | `300000` | Duplicate suppression window |
| `showSystemNotificationInForeground` | `false` | Fall back to system display when in-app UI is skipped |
| `inApp` | enabled, top, 5000ms | Custom in-app UI settings |
| `navigation` | `maxPending: 10` | Fallback route/params and queue limit |
| `inbox` | enabled, max 200 | Inbox settings and sync hook |
| `audio` | enabled, HTTPS only | Cache budgets and URL policy |
| `fiam` | enabled | Firebase In-App Messaging wrapper |
| `onEvent` | — | Event callback |

### Events

`NotificationManagerEventNames` provides canonical names: `sdk_initialized`,
`token_generated`, `token_refreshed`, `permission_granted`, `permission_denied`,
`notification_received`, `notification_displayed`, `notification_clicked`,
`notification_action_clicked`, `notification_opened`, `notification_dismissed`,
`notification_delivery_error`, `notification_scheduled`, `notification_read`,
`notification_deleted`, `inbox_updated`, `inapp_message_impression`, `inapp_message_clicked`,
`inapp_message_dismissed`, `navigation_completed`, `navigation_failed`,
`audio_playback_state_changed`, `audio_playback_error` and more.

---

## Related packages

- Flutter SDK: [`notification_manager_flutter`](https://pub.dev/packages/notification_manager_flutter)
- Shared protocol (Dart): [`notification_manager_protocol`](https://pub.dev/packages/notification_manager_protocol)
- Shared protocol (npm): [`notification-manager-protocol`](https://www.npmjs.com/package/notification-manager-protocol)
- Repository & issues: [github.com/akashkumar7313/notification_manager](https://github.com/akashkumar7313/notification_manager)

## Author & license

Built by **Akash Kumar Prajapati** — [LinkedIn](https://www.linkedin.com/in/akash-kumar-prajapati/).

MIT License © 2026 Akash Kumar Prajapati (Notification Manager). See [LICENSE](LICENSE).
