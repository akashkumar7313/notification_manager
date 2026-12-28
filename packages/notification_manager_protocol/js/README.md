<p align="center">
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/banner.png" alt="Notification Manager protocol" width="100%" />
</p>

<h1 align="center">notification-manager-protocol</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/notification-manager-protocol"><img src="https://img.shields.io/npm/v/notification-manager-protocol?style=flat-square&color=CB3837" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-protocol"><img src="https://img.shields.io/npm/dm/notification-manager-protocol?style=flat-square&color=22C55E" alt="npm downloads" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-protocol"><img src="https://img.shields.io/npm/l/notification-manager-protocol?style=flat-square&color=blue" alt="license" /></a>
  <a href="https://pub.dev/packages/notification_manager_protocol"><img src="https://img.shields.io/pub/v/notification_manager_protocol?style=flat-square&color=8B5CF6" alt="pub.dev mirror" /></a>
</p>

<p align="center">
  <b>Shared Notification Manager protocol v1.0</b> — one payload, one meaning across React Native, Flutter and your backend.
</p>

TypeScript/JavaScript implementation of the Notification Manager notification protocol:
payload parsing, validation, normalisation, Firebase Cloud Messaging mapping, canonical event
names and inbox models. Mirrors the Dart package
[`notification_manager_protocol`](https://pub.dev/packages/notification_manager_protocol) and is
the dependency used by
[`notification-manager-react-native`](https://www.npmjs.com/package/notification-manager-react-native).

---

## Installation

```bash
npm install notification-manager-protocol
# or
yarn add notification-manager-protocol
# or
pnpm add notification-manager-protocol
```

Requires Node.js 18+ (or a React Native / browser bundler that supports CommonJS + ES2020).

### Dependencies

Zero runtime dependencies. Only TypeScript is needed as a dev dependency to build from source.

---

## Quick start

### Parse and validate a notification payload

```ts
import { parsePayload } from 'notification-manager-protocol';

const result = parsePayload({
  id: 'order_2481',
  type: 'order',
  title: 'Order shipped',
  body: 'Your order #2481 is on the way',
  navigation: { route: '/orders/2481', params: { tab: 'timeline' } },
  data: { order_id: 2481 },
});

if (result.payload) {
  console.log(result.payload.id, result.payload.effectiveStyle); // order_2481 order
  console.log(result.payload.data.order_id); // "2481" (FCM-safe string)
  console.log(result.warnings); // non-fatal issues
} else {
  console.error(result.errors); // [{ code, path, message }]
}
```

Parsing is total: bad input never throws. Errors reject the payload (`payload === null`);
warnings drop only the offending optional field and keep the notification deliverable.

### Build an FCM HTTP v1 message

```ts
import { parsePayload, toFcmMessage } from 'notification-manager-protocol';

const { payload } = parsePayload({
  id: 'order_2481',
  type: 'order',
  title: 'Order shipped',
  body: 'Your order is on the way',
  image: 'https://example.com/order.png',
  actions: [{ id: 'track', title: 'Track order' }],
  navigation: { route: '/orders/2481' },
});

if (payload) {
  const message = toFcmMessage(payload, {
    token: 'device-fcm-token',
    channelId: 'orders',
    iosCategory: 'ORDER_ACTIONS',
  });

  // POST https://fcm.googleapis.com/v1/projects/<project>/messages:send
  console.log(JSON.stringify({ message }, null, 2));
}
```

The message contains both an OS-rendered `notification`/`apns.alert` block and the compact
`data.notification_manager_payload` source of truth so foreground, background, tap, inbox and
navigation flows all see the same payload. Keep the serialised payload ≤ 3800 bytes to stay
inside FCM's 4096-byte limit.

### Parse an inbound FCM message

```ts
import { payloadFromFcm } from 'notification-manager-protocol';

const result = payloadFromFcm(remoteMessage);
if (result.payload) {
  console.log(result.payload.title, result.payload.navigation);
}
```

### Events and inbox helpers

```ts
import {
  NotificationManagerEventNames,
  createEvent,
  makeInboxItem,
  parseInboxItem,
  NotificationManagerInboxSource,
} from 'notification-manager-protocol';

console.log(NotificationManagerEventNames.notificationClicked); // "notification_clicked"

const item = makeInboxItem({
  payload: result.payload!,
  source: NotificationManagerInboxSource.fcm,
});
const restored = parseInboxItem(JSON.stringify(item));
```

---

## API overview

| Export | Purpose |
| --- | --- |
| `parsePayload(input, options?)` | Validate + normalise string/object payloads, returns `{ payload, errors, warnings }` |
| `toFcmMessage(payload, options)` | Build an FCM HTTP v1 message with notification, data, Android and APNs blocks |
| `payloadFromFcm(remoteMessage)` | Parse `data.notification_manager_payload` or derive a payload from FCM fields |
| `effectiveStyle(payload)` | Resolve the in-app style from `style` or `type` |
| `isPayloadExpired(payload, now?)` | Check `created_at` + `ttl_seconds` |
| `isAllowedImageUrl` / `isAllowedDeepLink` / `isSafeRoute` | Security validators for URLs and routes |
| `makeNavigation` | Build a normalised `NotifyNavigation` |
| `NotificationManagerEventNames` | Canonical event names shared by Flutter, React Native and native engines |
| `NotificationManagerEventReliability`, `createEvent`, `eventFromMap` | Event metadata and constructors |
| `makeInboxItem`, `parseInboxItem`, `NotificationManagerInboxSource` | Inbox item model helpers |
| `NotificationManagerTypes`, `NotificationManagerStyles`, `NotificationManagerIcons`, `NotificationManagerPriority`, `NotificationManagerSound`, `NotificationManagerErrorCodes`, `NotificationManagerWarningCodes`, `NotificationManagerPayloadLimits` | Constants and limits |

### Parsing rules

- **Errors** reject the payload: `invalid_json`, `payload_not_object`, `payload_too_large`
  (> 8192 bytes), `missing_required`, `invalid_type`, `empty_value`, `too_long`,
  `invalid_format`, `unsupported_schema_version`, `payload_expired` (when expiry checking is on).
- **Warnings** keep the notification and drop the invalid optional field:
  `dropped_invalid_field`, `coerced_to_string`, `too_many_entries`, `actions_truncated`,
  `dropped_duplicate_action`, `unknown_field`, `schema_version_defaulted`,
  `payload_close_to_fcm_limit`, `payload_derived_from_fcm`.
- `data` and `navigation.params` values are coerced to strings (`40` → `"40"`, `true` → `"true"`).
- `image` must be `https://` unless `allowInsecureUrls: true`.
- `navigation.deep_link` allows `https://`, `http://` (opt-in) and configured custom schemes;
  `javascript:`, `data:`, `file:`, `vbscript:`, `blob:` and `about:` are always rejected.
- At most 3 actions with unique ids.

Full field list, JSON Schemas, fixtures and FCM mapping examples live in this package's
[`README` on GitHub](https://github.com/akashkumar7313/notification_manager/tree/main/packages/notification_manager_protocol).

---

## TypeScript

Type definitions are bundled (`dist/index.d.ts`). The package is strict-mode clean and
compiled to CommonJS ES2020 for broad React Native, Node and bundler compatibility.

```ts
import type { NotifyPayload, NotifyParseResult, NotificationManagerEvent } from 'notification-manager-protocol';
```

---

## Links

- [GitHub repository](https://github.com/akashkumar7313/notification_manager)
- [Issues](https://github.com/akashkumar7313/notification_manager/issues)
- [Dart mirror on pub.dev](https://pub.dev/packages/notification_manager_protocol)
- [React Native SDK](https://www.npmjs.com/package/notification-manager-react-native)
- [Changelog](CHANGELOG.md)

## Author & license

Built by **Akash Kumar Prajapati** — [LinkedIn](https://www.linkedin.com/in/akash-kumar-prajapati/).

MIT License © 2026 Akash Kumar Prajapati (Notification Manager). See [LICENSE](LICENSE).
