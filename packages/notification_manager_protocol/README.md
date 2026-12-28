# notification_manager_protocol

<p>
  <a href="https://pub.dev/packages/notification_manager_protocol"><img src="https://img.shields.io/pub/v/notification_manager_protocol?style=flat-square&color=8B5CF6" alt="pub.dev version" /></a>
  <a href="https://pub.dev/packages/notification_manager_protocol/score"><img src="https://img.shields.io/pub/points/notification_manager_protocol?style=flat-square&color=22C55E" alt="pub.dev points" /></a>
  <a href="https://www.npmjs.com/package/notification-manager-protocol"><img src="https://img.shields.io/npm/v/notification-manager-protocol?style=flat-square&color=CB3837" alt="npm version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

<p>
  <img src="https://raw.githubusercontent.com/akashkumar7313/notification_manager/main/docs/assets/banner.png" alt="Notification Manager" width="100%" />
</p>

Transport-neutral **Notification Manager protocol v1.0**: notification payload schema,
validation rules, Firebase Cloud Messaging mapping, analytics event names and inbox models.

The same rules ship in Dart (for Flutter) and TypeScript (for React Native and backends),
verified against shared JSON Schemas and fixtures.

| Language | Package | Source | Tests |
| --- | --- | --- | --- |
| Dart | [pub.dev: `notification_manager_protocol`](https://pub.dev/packages/notification_manager_protocol) | `lib/` | `dart test` (34 tests) |
| TypeScript | [npm: `notification-manager-protocol`](https://www.npmjs.com/package/notification-manager-protocol) | `js/` | `npm test` in `js/` (37 tests) |

## Installation

### Dart / Flutter

```bash
flutter pub add notification_manager_protocol
```

```dart
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

final result = NotifyPayloadParser.parse({
  'id': 'order_2481',
  'type': NotificationManagerTypes.order,
  'title': 'Order shipped',
  'body': 'Your order is on the way',
  'navigation': {'route': '/orders/2481'},
});

if (result.payload != null) {
  print(result.payload!.toMap());
} else {
  print(result.errors.map((e) => e.code).toList());
}
```

### TypeScript / JavaScript

```bash
npm install notification-manager-protocol
```

```ts
import { parsePayload, toFcmMessage } from 'notification-manager-protocol';

const result = parsePayload({
  id: 'order_2481',
  type: 'order',
  title: 'Order shipped',
  body: 'Your order is on the way',
  navigation: { route: '/orders/2481' },
});

if (result.payload) {
  const message = toFcmMessage(result.payload, { token: 'device-token' });
  console.log(message);
}
```

## Layout

- `lib/` – Dart package (`package:notification_manager_protocol/notification_manager_protocol.dart`)
- `js/` – TypeScript package (`notification-manager-protocol`)
- `schemas/` – JSON Schema 2020-12 documents for payload, event and inbox item
- `fixtures/payloads/` – inputs + expected validity, error/warning codes and
  normalised output
- `fixtures/fcm/` – inbound FCM message → payload fixtures

## Parsing rules

`parsePayload(input, options)` accepts a JSON string or a decoded map.

- **Errors** reject the payload (`payload == null`):
  `invalid_json`, `payload_not_object`, `payload_too_large` (> 8192 bytes),
  `missing_required`, `invalid_type` (required fields), `empty_value`,
  `too_long`, `invalid_format`, `unsupported_schema_version`, and
  `payload_expired` (only when `checkExpiry` is enabled).
- **Warnings** never reject the payload; the offending optional field is
  dropped and the notification is still delivered:
  `dropped_invalid_field`, `coerced_to_string`, `too_many_entries`,
  `actions_truncated`, `dropped_duplicate_action`, `unknown_field`,
  `schema_version_defaulted`, `payload_close_to_fcm_limit` (> 3800 bytes
  normalised so the whole FCM message stays ≤ 4096 bytes) and
  `payload_derived_from_fcm`.
- Errors and warnings are reported as `{code, path, message}` with a dotted
  path (`data.order_id`, `actions[1].title`, `navigation.params.id`).
- Unknown fields at any level are ignored with `unknown_field` (forward
  compatibility).
- `data` and `navigation.params` values are coerced from numbers/booleans to
  strings (`40` → `"40"`, `true` → `"true"`, `7.0` → `"7"`); nested objects
  and arrays are dropped. This keeps every value FCM-safe, since FCM `data`
  only carries strings.
- `created_at` requires an ISO-8601 timestamp with a timezone and is
  normalised to UTC with millisecond precision (`2026-12-28T10:00:00+05:30`
  → `2026-12-28T04:30:00.000Z`). `ttl_seconds` must be 1…604800.
- `image` must be `https://`, without credentials or whitespace, unless
  `allowInsecureUrls` is true. `navigation.deep_link` must be `https://`,
  `http://` (only with `allowInsecureUrls`) or a scheme listed in
  `allowedLinkSchemes`; `javascript:`, `data:`, `file:`, `vbscript:`,
  `blob:` and `about:` are always rejected. `navigation.route` must not
  contain `//` or `..`.
- At most 3 actions, with unique ids.
- `category` defaults to `type`. `priority` defaults to `normal`, `sound` to
  `default`, `vibration` to `true`. `style` is optional; the effective in-app
  style derives from `type` (`order` → `order`, `chat` → `chat`,
  `promo` → `promo`, `system` → `material`, anything else → `card`).

The normalised payload (`toMap()` / `JSON.stringify(payload)`) is a fixed
point: parsing it again (with the same options) produces no warnings and the
identical map. Key order is fixed and part of the contract:

```
schema_version, id, type, title, body, image?, icon?, navigation?,
data, actions, category, channel?, priority, sound, vibration, group?,
tag?, badge?, style?, in_app?, created_at?, ttl_seconds?
```

## FCM mapping

`toFcmMessage(payload, {token, channelId, iosCategory, androidIcon})` builds
an FCM HTTP v1 `message`:

```jsonc
{
  "token": "…",
  "notification": { "title": "…", "body": "…" },
  "data": {
    "notification_manager_payload": "{\"schema_version\":\"1.0\",…}", // compact JSON, source of truth
    "notification_manager_id": "order_123",
    "notification_manager_type": "order"
  },
  "android": {
    "priority": "HIGH",            // only when payload.priority == "high"
    "notification": {
      "channel_id": "notification_manager_default", // or payload.channel / config override
      "tag": "order_123",           // payload.tag ?? payload.id
      "image": "https://…",         // when present
      "icon": "…",                  // optional override
      "notification_count": 3       // payload.badge when present
    }
  },
  "apns": {
    "headers": { "apns-priority": "10", "apns-push-type": "alert" },
    "payload": {
      "aps": {
        "alert": { "title": "…", "body": "…" },
        "badge": 3,                  // when present
        "sound": "default",          // omitted for sound "none"
        "thread-id": "orders",       // payload.group
        "category": "ORDER_ACTIONS", // only when iosCategory is supplied
        "mutable-content": 1         // only when payload.image is present
      }
    },
    "fcm_options": { "image": "https://…" } // only when payload.image is present
  }
}
```

**Why both `notification` and `data`?** Android and iOS display the
`notification`/`aps.alert` block themselves when the app is backgrounded or
terminated; nothing runs in Dart/JS in that case. `data.notification_manager_payload`
carries the full payload so the app can show its custom in-app UI in the
foreground and can hydrate taps, inbox entries and navigation from the same
source of truth. Keep `notification_manager_payload` ≤ 3800 bytes so the whole message
stays within FCM's 4096-byte limit.

`payloadFromFcm(remote)` is the inbound counterpart. When
`data.notification_manager_payload` exists it is parsed directly. Otherwise a payload is
derived from `notification.title/body`, `notification.android.imageUrl` (or
`apple`/`ios`), `data.notification_manager_id`/`id`/`messageId`, `data.notification_manager_type`/`type`
(default `system`), `data.route`/`notification_manager_route`, `data.deep_link`/
`notification_manager_deep_link` and `sentTime`, with a `payload_derived_from_fcm` warning.
If a payload is derived without any id the result is invalid
(`missing_required@id`).

## Events

`NotificationManagerEventNames` lists the canonical events. Each has a documented
reliability:

- `on_device` – measured by the SDK (inbox, permissions, navigation, audio,
  custom in-app UI, FIAM API calls).
- `os_dependent` – only observable when the OS/Firebase chooses to invoke the
  app: `notification_received` (foreground), `notification_clicked`,
  `notification_opened` (cold start via a tap), `notification_dismissed`
  (Android dismiss broadcast; not available on iOS for OS-rendered
  notifications), `notification_action_clicked`, `notification_displayed`.
- `firebase_console_only` / `backend_required` – reserved for metrics that
  require Firebase Analytics or the developer's backend. Notification Manager never
  fabricates these.

There is no event that reliably proves an OS-displayed push arrived on a
device that never foregrounds the app; confirmed delivery requires a backend
or FCM delivery reports.

## Running the tests

```bash
# Dart
dart pub get && dart test

# TypeScript
cd js && npm install && npm test
```

## Author & license

Built by **Akash Kumar Prajapati** — [LinkedIn](https://www.linkedin.com/in/akash-kumar-prajapati/).

MIT License © 2026 Akash Kumar Prajapati (Notification Manager). See [`LICENSE`](LICENSE).
