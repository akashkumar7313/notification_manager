# Notification Manager Architecture

> Status: design baseline for v1.0. Everything described under "Implemented" is exercised by
> tests or builds; anything aspirational is under "Future (not implemented)".

## 1. Design principles

1. **One payload, one meaning.** Flutter and React Native parse the same versioned JSON with
   the same rules and the same shared fixtures. Normalised output must be identical.
2. **Firebase is transport, not the product.** FCM delivers bytes; Notification Manager owns validation,
   display, dedup, inbox, navigation, analytics events and in-app UI. This lets one pipeline
   serve FCM notifications, data-only messages, local notifications and manual triggers.
3. **Native engines own OS surfaces.** System notifications, channels/categories, scheduling,
   permission prompts, taps/actions/dismiss and media playback are implemented in Kotlin and
   Swift, not faked in JavaScript/Dart.
4. **Never crash on bad input.** Parsing returns a result object (`payload`, `errors`,
   `warnings`). Invalid notifications become `notification_delivery_error` events.
5. **Fail soft without Firebase.** SDKs catch Firebase init/token errors, emit events and keep
   local features working.
6. **No forced navigation library.** Navigation goes through a tiny adapter contract with a
   queue, readiness gate, fallback and dedup.
7. **Secrets never ship.** Server key / service account files are only used by out-of-tree
   scripts reading env vars.

## 2. Monorepo layout

```
packages/
  notification_manager_protocol/            Shared spec: JSON Schemas, fixtures, Dart impl + TS impl (js/)
  notification_manager_platform_interface/  Federated platform interface + MethodChannel codec
  notification_manager/                     App-facing Flutter SDK + Kotlin + Swift + NSE template
  notification_manager_go_router/           Optional GoRouter adapter (keeps go_router out of core)
  notification_manager_react_native/        App-facing React Native SDK (`notification-manager`)
examples/
  flutter_demo/                    Working Flutter demo app
  react_native_demo/               Working React Native demo app (New Architecture)
backend/                           Architecture only (not implemented in this phase)
dashboard/                         Architecture only (not implemented in this phase)
docs/                              Guides
scripts/                           Bootstrap, test-all, payload validator, test-push sender
.github/workflows/                 CI: format, analyze, tests, builds, version validation
```

## 3. Layered architecture

```
┌──────────────────────────── App code ─────────────────────────────┐
│  NotificationManager.initialize(config)  ·  onEvent  ·  inbox  ·  navigation  │
└───────────────────────────────┬───────────────────────────────────┘
                                │  (Dart / TypeScript)
┌───────────────────────────────▼───────────────────────────────────┐
│                     Notification Manager Core (per SDK)                         │
│  NotificationManagerClient (facade + lifecycle)                                │
│  ├─ Config / state            ├─ EventBus (dedup, adapters)        │
│  ├─ PushEngine (FCM)          ├─ InboxManager (store, sync iface)  │
│  ├─ DeliveryPipeline          ├─ NavigationManager (queue/adapter) │
│  │   parse → dedup → inbox    ├─ InAppController (queue/overlay)   │
│  │   → custom UI or system    ├─ FiamBridge (FIAM only, separate)  │
│  │   → events                 └─ AudioManager (validated calls)    │
└──────────────┬──────────────────────────────┬──────────────────────┘
               │ MethodChannel / NativeModule │ EventChannel / emitter
┌──────────────▼──────────────┐  ┌────────────▼──────────────────────┐
│  notification_manager_protocol (Dart/TS) │  │  Native engine (Kotlin / Swift)    │
│  validation, normalization, │  │  parser (same rules), channels /   │
│  FCM mapping, event names   │  │  categories, local display, image, │
└─────────────────────────────┘  │  actions, dedup, scheduling, taps, │
                                 │  audio service / AVPlayer, proxy   │
                                 └────────────┬──────────────────────┘
                                              │
                    FCM (firebase_messaging / RNFirebase)  ·  OS notification centers / media sessions
```

### Why delivery logic lives in Dart/TS, with a native mirror

- Foreground FCM messages arrive in the Dart/JS layer (FlutterFire `onMessage`, RNFirebase
  `onMessage`). The shared pipeline decides: custom in-app UI (if enabled and host attached) or
  system notification.
- Background/terminated messages with an FCM `notification` block are displayed by the OS
  (FCM SDK). Taps are delivered to Dart/JS through FlutterFire (`getInitialMessage`,
  `onMessageOpenedApp`) or RNFirebase (`getInitialNotification`, `onNotificationOpenedApp`).
- Background data-only messages hit the registered background handler (Flutter background
  isolate / RN headless JS), which parses, stores in inbox and asks the native engine to show
  a local notification.
- Native engines still contain their own parser for defense in depth, cold-start payloads read
  from launch intents and scheduled notifications. Native parser results are covered by
  native tests against the same fixture directory.

## 4. Delivery pipeline (shared semantics)

```
Raw input sources:
  A. FCM foreground message (Dart/JS)
  B. FCM background/quit tap (Dart/JS via FlutterFire/RNFirebase)
  C. Local notificationManager notification tap/action/dismiss (native event)
  D. Manual API call: showLocalNotification / showInApp
  E. Background data-only message (background handler)

For every source:
  1. Extract raw payload map:
       data["notification_manager_payload"] (JSON string)  → parse
       else build from FCM notification + data (protocol.payloadFromFcm)
  2. Protocol.parse(raw, limits) → {payload?, errors[], warnings[]}
       errors  → event notification_delivery_error(stage=payload) and stop
  3. Dedup:
       - "shown" ledger: notification.id within dedupWindow → skip display
       - "event" ledger: dedup key (kind:notificationId[:actionId][:messageId]) TTL → skip event
  4. Inbox (if enabled): upsert item (receivedAt, read=false)
  5. Display decision (foreground/received-while-active):
       custom in-app UI eligible (inAppEnabled && host attached && style≠none && in_app.enabled≠false) → InAppController
       else if system display enabled → native.showNotification(payload)
  6. Emit events: notification_received; notification_displayed (after native ack / in-app impression);
     inapp_message_impression etc.
```

- **Dedup keys**: a second signal for the same tap (e.g. both native cold-start capture and
  FlutterFire `getInitialMessage`) is collapsed by `click:<id>:<action>` with TTL.
- **Expiry**: if `created_at` + `ttl_seconds` is in the past the payload is rejected with
  `payload_expired` and an error event is emitted.
- **Dismiss events**: reliable only for notifications Notification Manager displayed locally (Android
  deleteIntent, iOS `UNNotificationDismissActionIdentifier`). OS-displayed FCM notifications in
  background/terminated cannot be reliably observed as dismissed — documented, never faked.

## 5. Protocol

- Payload JSON Schema (`schema_version` `"1.0"`) in `packages/notification_manager_protocol/schema/`.
- Normalisation rules: `data` and `navigation.params` scalar values are coerced to strings
  (FCM data is string-only); nested objects there are dropped with a warning. Unknown fields
  are preserved nowhere and produce `unknown_field` warnings (forward compatible).
- Error codes are stable strings (`missing_required`, `invalid_type`, `invalid_format`,
  `payload_too_large`, …). Warnings use `dropped_invalid_field`, `unknown_field`, etc.
- FCM mapping lives in the protocol (`buildFcmMessage(payload, platformOptions)`), used by
  tests and `scripts/send-test-push.mjs`. Canonical shape:
  - `data.notification_manager_payload` = compact JSON string of the whole payload (source of truth in app).
  - `notification.{title,body,image}` + `android.notification.{channel_id,image,tag,icon,color,notification_count}`
    + `apns.payload.aps.{alert,mutable-content,sound,badge,thread-id,category}` so the OS can
    display it while the app is background/terminated. `apns.payload.aps.category` is only set
    when the caller supplies a pre-registered `iosCategory`.
  - Whole message must stay ≤ 4096 bytes (FCM limit). Parser warns above 3800 bytes for the
    payload JSON and rejects above 8192 bytes.

## 6. Events

Envelope: `{ id, name, timestamp, notification_id?, attributes{primitive}, source }`.
Emitted through a broadcast stream (`NotificationManager.events` / `NotificationManager.onEvent`) and optional sinks
(`EventSink` in Dart, `onEvent` callback in TS; adapters for Firebase Analytics are opt-in).
Reliability is declared per event type in the protocol: `on_device`, `os_dependent`,
`firebase_console_only`, `backend_required`. See `docs/events.md`.

## 7. Navigation

`NotifyNavigationTarget { route?, params, deepLink? }`.

- Manager states: `pending` queue → adapter attached + `isReady` → flush in FIFO order.
- Adapters must reject unsafe targets: schemes limited to `https` plus
  `config.security.allowedLinkSchemes`; route strings must not start with `//` or contain
  whitespace/control characters (`..` segments rejected).
- If adapter returns `notHandled` (unknown route) → try `config.navigation.fallbackRoute` once
  → else emit `navigation_failed` (never throws into the app).
- Adapters:
  - `NavigatorAdapter` (navigatorKey + route builder map or `onGenerateRoute`).
  - `GoRouterAdapter` (route→location templates, query leftover params; validates match with
    `configuration.findMatch(uri).isError` before `router.go`).
  - `ReactNavigationAdapter` (navigationContainerRef + optional route map / deep-link resolver,
    waits for `isReady`/`state` event).
  - Custom: implement `NotificationManagerNavigationAdapter` (Dart) / `NavigationAdapter` (TS).

## 8. Inbox

- `InboxItem {id, payload, receivedAt, read, source}` persisted as JSON.
- Dart: `SharedPreferences` default store (configurable `NotificationManagerInboxStore`).
  RN: AsyncStorage default store (configurable `InboxStore`).
- Retention: `maxItems` (default 100) and optional `maxAgeDays`; pruning on write.
- API: list/page/category filter/unreadOnly, markRead, markAllRead, delete, clear, unreadCount,
  `sync()` with optional `InboxSyncAdapter { pull(since) → items, push(ops) }`.
- No sensitive data handling beyond storing the payload the app chose to send. Documented:
  do not put secrets/PII in notification payloads.

## 9. Native engines

### Shared responsibilities (Kotlin & Swift ports)

- Strict config (default channel, channel definitions, icons, dedup window, foreground
  presentation, allowed audio schemes).
- Local notification display: title/body, large image (downloaded, downscaled, time-limited),
  actions (≤3) with action-specific navigation, group + summary, priority, sound, vibration,
  badge, channel/category.
- Display dedup ledger + active notification registry (payload retained for tap/dismiss).
- Event outbox: events produced while no listener is attached are queued and drained on attach.
- Scheduling: one-shot notifications at an epoch time; pending list; cancel by id / all.
- Audio: streaming playback, queue, play/pause/resume/stop/seek, next/prev, artwork cache,
  media notification / Now Playing, headset & interruption handling, state + error events.

### Android specifics

- Channels created at `configure`; user-modified channel settings are never overwritten
  (only name/description updated via `createNotificationChannel` semantics — importance/sound
  are immutable after creation, documented).
- Click/action `PendingIntent.getActivity` launches the app's launcher activity with extras
  (`notification_manager_payload`, `notification_manager_action_id`, `notification_manager_from_local`); plugin reads them in
  `onAttachedToEngine`/`onNewIntent` for cold start and warm taps. Dismiss uses a
  `BroadcastReceiver` writing to the event outbox because it cannot launch an activity.
- Exact scheduling uses `AlarmManager.setExactAndAllowWhileIdle` when permitted and falls back
  to `setAndAllowWhileIdle`; `BootReceiver` restores schedules after reboot. No `USE_EXACT_ALARM`.
- Audio: a foreground `Service` (`mediaPlayback` type) with `MediaPlayer`, framework
  `MediaSession`, `Notification.MediaStyle`, audio-focus + becoming-noisy handling. No external
  media dependency, so minSdk 24 is unchanged.
- `POST_NOTIFICATIONS` requested at runtime via the attached Activity.

### iOS specifics

- **Delegate proxy.** FlutterFire 17.2 configures itself as `UNUserNotificationCenter.delegate`
  and forwards callbacks to a pre-existing delegate, while RNFirebase/Notifee may set their own.
  Notification Manager installs `NotificationManagerNotificationCenterProxy` which wraps whatever delegate is currently
  set and stays order-independent:
  - remote FCM notifications (`aps` + `gcm.message_id`): forwarded to the wrapped delegate
    (FlutterFire/RNFirebase invokes Dart/JS callbacks and completions);
  - Notification Manager local notifications (`notification_manager_local`): handled by Notification Manager directly (tap, action,
    dismiss, foreground presentation);
  - other local notifications: forwarded; completion is guaranteed by the proxy.
- Local notifications: dynamic `UNNotificationCategory` per action set, attachments downloaded
  before scheduling, `UNTimeIntervalNotificationTrigger`/`UNCalendarNotificationTrigger`,
  dedup ledger in `UserDefaults`, pending payload registry for actions.
- Scheduling persists in the system pending request list; no reboot handling needed.
- Audio: `AVPlayer` stream, `AVAudioSession` `.playback`, `MPNowPlayingInfoCenter`,
  `MPRemoteCommandCenter` (play/pause/toggle/next/prev/changePosition/stop),
  interruption + route-change handling. Background playback requires the host app's
  `UIBackgroundModes` to include `audio`.
- Notification Service Extension source template provided (`NotificationManagerNotificationService.swift`)
  for mutable-content images on background FCM notifications; adding the target is an Xcode
  step documented in `docs/ios-setup.md`.

## 10. Firebase In-App Messaging (FIAM)

FIAM is separate from FCM and from Notification Manager custom in-app UI and is never simulated.

- Flutter (SDK 0.10.3 verified): wraps `setMessagesSuppressed`, `triggerEvent`,
  `setAutomaticDataCollectionEnabled`, `setCustomDisplayEnabled`; subscribes to
  `onMessageImpression`, `onMessageClicked`, `onMessageDismissed`, `onMessageDisplayError`,
  and (custom-display mode) `onMessageDisplay` which maps campaign messages into the Notification Manager
  in-app host, reporting back `impress/click/dismiss` as required by the plugin.
- React Native (RNFirebase 27.2 verified): only suppression, automatic data collection and
  `triggerEvent` exist. No impression/click/dismiss stream is exposed by the wrapper, so none
  is claimed; those metrics remain in Firebase Analytics/console. Notification Manager emits a single
  `fiam_trigger_sent` event when the app triggers a contextual event.
- Prerequisites for both: Firebase Analytics enabled in the project, campaigns published in
  the console (not "Test on device" only), and platform requirements documented in
  `docs/in-app.md`.

## 11. Custom in-app UI

- `NotificationManagerInAppHost` (Dart widget) / `<NotificationManagerInAppHost>` (RN component) mounted once above the
  navigator (e.g. `MaterialApp.builder` / root view). It renders the queue head.
- Controller queue: one visible message, FIFO of pending (bounded). Messages without a host
  fall back to system local notifications for FCM delivery; manual `showInApp` queues until a
  host attaches or times out.
- Built-in templates chosen by payload `style`:
  `minimal` → MinimalBanner, `material` → MaterialBannerNotification, `promo` → PromotionalPopup,
  `image` → ImagePopup, `fullscreen` → FullScreenPopup, `chat` → ChatNotification,
  `order` → OrderNotification. Unknown/custom styles can be mapped via `builders`/`customBuilder`.
- Theme controls colors, fonts, radius, animation duration/curve, position, default duration,
  dismissibility, light/dark adaptation. Every template emits impression / click / dismiss
  through the shared event bus with `source: custom`.

## 12. Security model

- Payload URL fields must be `https` (http only if `allowInsecureUrls` is explicitly enabled),
  no `file:`, `data:`, `javascript:`; lengths capped.
- Deep links/route strings validated; allowed schemes configurable; no arbitrary class or
  selector invocation from payloads.
- Images fetched with short timeouts and size caps; audio streamed from https only.
- No logging of payload bodies unless `debugLogging` is true; debug logs redact `data` and
  tokens.
- Event attributes never include the FCM token unless the app opts in? (token events carry the
  token by design for backend registration — documented; apps can filter via event sink.)
- No secrets in packages; `.env.example` only.

## 13. Backend & dashboard (future, not implemented)

Architecture only; see `backend/README.md` and `dashboard/README.md`. Device tokens should be
stored server-side keyed by an opaque install id; sending uses Firebase Admin SDK with
credentials loaded from a secret manager; the mobile SDK only talks to the backend through an
app-provided `InboxSyncAdapter` / token registration callback.

## 14. Key trade-offs and limitations (honest list)

| Decision / limit | Consequence |
|---|---|
| Own native notification engine instead of `flutter_local_notifications` | One delegate/pipeline, consistent with RN; consumer Android builds do not need core-library desugaring. Trade-off: Notifee/FLN-specific features (e.g. Android custom chronometer styles, notification grouping in FLN) are not all replicated. |
| Own native engine instead of Notifee for display | Notifee is supported only as an optional event/display adapter in RN (`notification-manager/notifee`), not required. |
| OS-displayed FCM notifications (background/terminated) are rendered by FCM, not Notification Manager | Action buttons/custom styling need a pre-registered iOS category or data-only + local display; dismiss is not observable. |
| Android 13+ permission state cannot be distinguished between "not asked" and "denied" | SDK reports `denied` and tracks whether it has requested; documented (FlutterFire caveat). |
| iOS background data delivery is not guaranteed | APNs may throttle/drop `content-available` pushes; documented. |
| Android force-stop stops all delivery until app is reopened | OS behaviour, tested/documented. |
| iOS force-quit stops silent/background pushes until reopen | OS behaviour, documented. |
| FIAM delivery is controlled by Firebase (frequency, trigger conditions) | Notification Manager cannot force display; only trigger events and suppression. |
| Audio streams over HTTPS rather than pre-downloading | Avoids large downloads; offline playback is not supported. Artwork is cached in memory with a size cap. |
| Backend/dashboard not built in this phase | Only interfaces (`InboxSyncAdapter`, token callback) exist. |
