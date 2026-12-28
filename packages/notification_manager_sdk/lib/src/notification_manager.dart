import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import 'audio/audio_controller.dart';
import 'config.dart';
import 'dedup.dart';
import 'events.dart';
import 'in_app/in_app_controller.dart';
import 'in_app/in_app_message.dart';
import 'inbox/inbox_manager.dart';
import 'inbox/inbox_store.dart';
import 'navigation/navigation_adapter.dart';
import 'navigation/navigation_manager.dart';
import 'push/fiam.dart';
import 'push/transport.dart';

/// A scheduled local notification returned by [NotificationManager.getPendingLocalNotifications].
class NotificationManagerPendingLocalNotification {
  const NotificationManagerPendingLocalNotification({
    required this.payload,
    required this.scheduledAt,
  });

  final NotifyPayload payload;

  /// UTC instant at which the notification will be delivered.
  final DateTime scheduledAt;

  @override
  String toString() =>
      'NotificationManagerPendingLocalNotification(${payload.id} @ $scheduledAt)';
}

/// NotificationManager SDK entry point.
///
/// Apps normally use the shared [NotificationManager.instance]:
///
/// ```dart
/// await NotificationManager.instance.configure(NotificationManagerConfig(...));
/// NotificationManager.instance.events.listen((event) => ...);
/// ```
///
/// Tests and multi-instance setups may construct `NotificationManager(platform: ...,
/// transport: ..., inboxStore: ...)` with injected dependencies. Each instance
/// must be configured exactly once with [configure].
class NotificationManager {
  NotificationManager({
    NotificationManagerPlatform? platform,
    this._transport,
    this._inboxStore,
    DateTime Function()? clock,
    this._tokenTimeout = const Duration(seconds: 10),
  }) : _platform = platform ?? NotificationManagerPlatform.instance,
       _clock = clock ?? DateTime.now {
    _bus = NotificationManagerEventBus(
      historySize: 100,
      onEvent: (NotificationManagerEvent event) {
        try {
          _config?.onEvent?.call(event);
        } catch (_) {
          // Consumer callbacks must never break SDK internals.
        }
      },
    );
    _fiam = NotificationManagerFIAM(events: _bus);
  }

  /// Shared SDK instance used by applications.
  static final NotificationManager instance = NotificationManager();

  static const Duration _tapDismissWindow = Duration(seconds: 5);

  final NotificationManagerPlatform _platform;
  final NotificationManagerPushTransport? _transport;
  final NotificationManagerInboxStore? _inboxStore;
  final DateTime Function() _clock;
  final Duration _tokenTimeout;

  late final NotificationManagerEventBus _bus;
  late final NotificationManagerFIAM _fiam;

  NotificationManagerConfig? _config;
  NotificationManagerProtocolOptions _options =
      const NotificationManagerProtocolOptions();
  NotificationManagerDeduplicator? _dedup;
  NotificationManagerInboxManager? _inbox;
  NotificationManagerNavigationManager? _navigation;
  NotificationManagerInAppController? _inApp;
  NotificationManagerAudioController? _audio;

  final List<NotificationManagerNavigationAdapter> _pendingAdapters =
      <NotificationManagerNavigationAdapter>[];
  final List<StreamSubscription<Object?>> _transportSubs =
      <StreamSubscription<Object?>>[];
  StreamSubscription<Map<String, Object?>>? _nativeEventSub;
  final Map<String, DateTime> _recentTaps = <String, DateTime>{};

  bool _configured = false;
  bool _disposed = false;
  bool _transportReady = false;
  String? _token;
  NotificationManagerPermissionStatus _permissionStatus =
      NotificationManagerPermissionStatus.unknown;

  /// Whether [configure] completed on this instance.
  bool get isConfigured => _configured;

  /// The active configuration. Throws [StateError] before [configure].
  NotificationManagerConfig get config {
    final NotificationManagerConfig? value = _config;
    if (value == null) {
      throw StateError(
        'NotificationManager is not configured. Call await NotificationManager.instance.configure(...) first.',
      );
    }
    return value;
  }

  /// Broadcast event stream. Every [NotificationManagerEvent] emitted by the SDK appears
  /// here and in [recentEvents]. Events are also delivered to
  /// [NotificationManagerConfig.onEvent].
  Stream<NotificationManagerEvent> get events => _bus.stream;

  /// The most recent events, oldest first (bounded ring buffer).
  List<NotificationManagerEvent> get recentEvents => _bus.recent;

  /// Inbox manager. Available after [configure].
  NotificationManagerInboxManager get inbox => _require(_inbox, 'inbox');

  /// Navigation manager. Available after [configure].
  NotificationManagerNavigationManager get navigation =>
      _require(_navigation, 'navigation');

  /// Custom in-app UI controller. Available after [configure].
  NotificationManagerInAppController get inApp => _require(_inApp, 'inApp');

  /// Audio notification controller. Available after [configure].
  NotificationManagerAudioController get audio => _require(_audio, 'audio');

  /// Firebase In-App Messaging bridge. Always available; [NotificationManagerFIAM.isAvailable]
  /// reports whether a backend is attached.
  NotificationManagerFIAM get fiam => _fiam;

  /// Current FCM registration token, when a push transport is available.
  ///
  /// The token is never written to events or logs by NotificationManager. Send it to your
  /// backend to target this device.
  String? get deviceToken => _token;

  /// Last permission status known to the SDK.
  NotificationManagerPermissionStatus get permissionStatus => _permissionStatus;

  /// Whether the push transport initialised successfully.
  bool get pushAvailable => _transportReady;

  // -------------------------------------------------------------------------
  // Configuration
  // -------------------------------------------------------------------------

  /// Initialises NotificationManager. Call once, typically in `main()` before `runApp`.
  ///
  /// The method never throws for external failures: a missing native engine,
  /// missing Firebase configuration files or a failed token fetch are reported
  /// as `notification_delivery_error` events and all remaining features stay
  /// available. Calling it twice on the same instance throws [StateError].
  Future<void> configure(NotificationManagerConfig config) async {
    if (_disposed) {
      throw StateError('This NotificationManager instance was disposed.');
    }
    if (_config != null) {
      throw StateError(
        'NotificationManager is already configured. configure() may only be called once per instance.',
      );
    }
    _config = config;
    _options = NotificationManagerProtocolOptions(
      allowInsecureUrls: config.allowInsecureUrls,
      allowedLinkSchemes: List<String>.unmodifiable(config.allowedLinkSchemes),
    );
    _dedup = NotificationManagerDeduplicator(
      window: config.dedupWindow,
      clock: _clock,
    );
    _inbox = NotificationManagerInboxManager(
      store:
          _inboxStore ??
          NotificationManagerSharedPreferencesInboxStore(
            storageKey: config.inbox.storageKey,
          ),
      events: _bus,
      sync: config.inbox.sync,
      maxItems: config.inbox.maxItems,
      storageKey: config.inbox.storageKey,
      enabled: config.inbox.enabled,
      clock: _clock,
    );
    _navigation = NotificationManagerNavigationManager(
      config: config.navigation,
      events: _bus,
      clock: _clock,
    );
    for (final NotificationManagerNavigationAdapter adapter
        in _pendingAdapters) {
      _navigation!.addAdapter(adapter);
    }
    _pendingAdapters.clear();
    _inApp = NotificationManagerInAppController(
      config: config.inApp,
      events: _bus,
      clock: _clock,
      onTap: _onInAppTap,
      onAction: _onInAppAction,
    );
    _audio = NotificationManagerAudioController(
      platform: _platform,
      events: _bus,
      config: config.audio,
      allowInsecureUrls: config.allowInsecureUrls,
    );

    bool nativeReady = false;
    try {
      await _platform.initialize(config.toNativeConfig());
      nativeReady = true;
    } catch (error) {
      _emitDeliveryError('native_init', _platformErrorCode(error));
    }
    _nativeEventSub = _platform.events.listen(
      (Map<String, Object?> event) {
        unawaited(_handleNativeEvent(event));
      },
      onError: (Object error) {
        _emitDeliveryError('native_events', _platformErrorCode(error));
      },
    );

    await _inbox!.load();

    // Read the launch notification now, but dispatch it after `sdk_initialized`.
    Map<String, Object?>? initialLocal;
    if (nativeReady) {
      try {
        initialLocal = await _platform.getInitialNotification();
      } catch (error) {
        _emitDeliveryError('initial_notification', _platformErrorCode(error));
      }
    }

    // Push transport (Firebase Cloud Messaging by default).
    Map<String, Object?>? initialRemote;
    final NotificationManagerPushTransport? transport = _transport;
    if (config.firebaseEnabled && transport != null) {
      try {
        await transport.initialize();
        _transportReady = true;
      } on NotificationManagerTransportException catch (error) {
        _emitDeliveryError(error.stage, error.code);
      } catch (error) {
        _emitDeliveryError('firebase_init', error.runtimeType.toString());
      }
      if (_transportReady) {
        _subscribeTransport(transport);
        try {
          final String? token = await transport.getToken().timeout(
            _tokenTimeout,
          );
          if (token != null && token.isNotEmpty) {
            _token = token;
            _bus.emitNamed(
              NotificationManagerEventNames.tokenGenerated,
              attributes: <String, Object?>{'token_length': token.length},
            );
          }
        } on TimeoutException {
          _emitDeliveryError('token', 'timeout');
        } on NotificationManagerTransportException catch (error) {
          _emitDeliveryError(error.stage, error.code);
        } catch (error) {
          _emitDeliveryError('token', error.runtimeType.toString());
        }
        try {
          initialRemote = await transport.getInitialMessage();
        } on NotificationManagerTransportException catch (error) {
          _emitDeliveryError(error.stage, error.code);
        } catch (error) {
          _emitDeliveryError('initial_message', error.runtimeType.toString());
        }
        if (config.fiam.enabled) {
          try {
            _fiam.attach(FirebaseFIAMBackend());
          } catch (error) {
            _emitDeliveryError('fiam', _errorCode(error));
          }
        }
      }
    }

    _configured = true;
    _bus.emitNamed(
      NotificationManagerEventNames.sdkInitialized,
      attributes: <String, Object?>{
        'platform': defaultTargetPlatform.name,
        'native': nativeReady,
        'push': _transportReady,
        'inbox': config.inbox.enabled,
        'fiam': _fiam.isAvailable,
      },
    );

    // Cold-start taps: a local notification tap is handled first, then a
    // remote notification that launched the app. Click dedup makes handling
    // both harmless when they refer to the same notification.
    if (initialLocal != null) {
      await _handleNativeEvent(initialLocal);
    }
    if (initialRemote != null) {
      await _handleRemoteOpen(initialRemote, coldStart: true);
    }

    if (config.autoRequestPermission) {
      _scheduleAutoPermissionRequest();
    }
  }

  void _scheduleAutoPermissionRequest() {
    void run() {
      unawaited(requestPermission());
    }

    try {
      WidgetsBinding.instance.addPostFrameCallback((Duration _) => run());
    } catch (_) {
      // No widget binding (pure Dart tests): request on the next microtask.
      scheduleMicrotask(run);
    }
  }

  // -------------------------------------------------------------------------
  // Permissions
  // -------------------------------------------------------------------------

  /// Requests notification permission.
  ///
  /// Uses the push transport when Firebase is ready (which on iOS also
  /// registers for remote notifications), otherwise the native engine. Emits
  /// `permission_granted` or `permission_denied`; failures return
  /// [NotificationManagerPermissionStatus.unknown] and emit `notification_delivery_error`.
  Future<NotificationManagerPermissionStatus> requestPermission() async {
    config;
    final NotificationManagerPushTransport? transport = _transport;
    NotificationManagerPermissionStatus status;
    if (_transportReady && transport != null) {
      try {
        status = await transport.requestPermission();
      } on NotificationManagerTransportException catch (error) {
        _emitDeliveryError(error.stage, error.code);
        status = await _platformPermission();
      } catch (error) {
        _emitDeliveryError('permission', _errorCode(error));
        status = await _platformPermission();
      }
    } else {
      status = await _platformPermission();
    }
    _permissionStatus = status;
    if (status == NotificationManagerPermissionStatus.granted ||
        status == NotificationManagerPermissionStatus.provisional) {
      _bus.emitNamed(
        NotificationManagerEventNames.permissionGranted,
        attributes: <String, Object?>{'status': status.wire},
      );
    } else if (status == NotificationManagerPermissionStatus.denied) {
      _bus.emitNamed(
        NotificationManagerEventNames.permissionDenied,
        attributes: <String, Object?>{'status': status.wire},
      );
    }
    return status;
  }

  Future<NotificationManagerPermissionStatus> _platformPermission() async {
    try {
      return await _platform.requestPermission();
    } catch (error) {
      _emitDeliveryError('permission', _platformErrorCode(error));
      return NotificationManagerPermissionStatus.unknown;
    }
  }

  /// Reads the current permission status from the OS. Falls back to the last
  /// known status when the native engine is unavailable.
  Future<NotificationManagerPermissionStatus> getPermissionStatus() async {
    config;
    try {
      final NotificationManagerPermissionStatus status = await _platform
          .getPermissionStatus();
      if (status != NotificationManagerPermissionStatus.unknown) {
        _permissionStatus = status;
        return status;
      }
    } catch (error) {
      _emitDeliveryError('permission_status', _platformErrorCode(error));
    }
    return _permissionStatus;
  }

  /// Opens the OS notification settings for this app. Returns `false` when the
  /// native engine is unavailable.
  Future<bool> openNotificationSettings() async {
    config;
    try {
      await _platform.openNotificationSettings();
      return true;
    } catch (error) {
      _emitDeliveryError('open_settings', _platformErrorCode(error));
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Local notifications
  // -------------------------------------------------------------------------

  /// Shows a local notification immediately through the native engine.
  ///
  /// The native engine deduplicates unscheduled notifications with the same
  /// payload id within `dedupWindow`. Returns a [NotificationManagerShowResult]; never
  /// throws. A displayed notification is also stored in the inbox
  /// ([NotificationManagerInboxSource.local]) and reported as `notification_displayed`
  /// (`source: local`).
  Future<NotificationManagerShowResult> showLocalNotification(
    NotifyPayload payload,
  ) async {
    config;
    final String? invalid = _validatePayload(payload);
    if (invalid != null) {
      _emitDeliveryError('validate', invalid, notificationId: payload.id);
      return NotificationManagerShowResult(displayed: false, error: invalid);
    }
    try {
      final NotificationManagerShowResult result = await _platform
          .showLocalNotification(<String, Object?>{'payload': payload.toMap()});
      if (result.displayed) {
        await _inbox!.addPayload(
          payload,
          source: NotificationManagerInboxSource.local,
        );
        _bus.emitNamed(
          NotificationManagerEventNames.notificationDisplayed,
          notificationId: payload.id,
          attributes: <String, Object?>{
            'source': 'local',
            'style': payload.effectiveStyle,
            'type': payload.type,
          },
        );
      } else if (result.error != null) {
        _emitDeliveryError(
          'show_local',
          result.error!,
          notificationId: payload.id,
        );
      }
      return result;
    } catch (error) {
      final String code = _platformErrorCode(error);
      _emitDeliveryError('show_local', code, notificationId: payload.id);
      return NotificationManagerShowResult(displayed: false, error: code);
    }
  }

  /// Schedules a local notification for the absolute instant [when].
  ///
  /// Scheduling the same payload id again replaces the pending notification.
  /// A time in the past delivers immediately. Returns `true` when the native
  /// engine accepted the schedule and emits `notification_scheduled`; also
  /// records the payload in the inbox.
  Future<bool> scheduleLocalNotification(
    NotifyPayload payload,
    DateTime when,
  ) async {
    config;
    final String? invalid = _validatePayload(payload);
    if (invalid != null) {
      _emitDeliveryError('validate', invalid, notificationId: payload.id);
      return false;
    }
    final DateTime scheduledAt = when.toUtc();
    try {
      await _platform.scheduleLocalNotification(<String, Object?>{
        'payload': payload.toMap(),
        'scheduled_at_ms': scheduledAt.millisecondsSinceEpoch,
      });
    } catch (error) {
      _emitDeliveryError(
        'schedule_local',
        _platformErrorCode(error),
        notificationId: payload.id,
      );
      return false;
    }
    await _inbox!.addPayload(
      payload,
      source: NotificationManagerInboxSource.local,
    );
    final int delayMs = scheduledAt.difference(_clock()).inMilliseconds;
    _bus.emitNamed(
      NotificationManagerEventNames.notificationScheduled,
      notificationId: payload.id,
      attributes: <String, Object?>{
        'scheduled_at_ms': scheduledAt.millisecondsSinceEpoch,
        'delay_ms': delayMs < 0 ? 0 : delayMs,
        'type': payload.type,
      },
    );
    return true;
  }

  /// Cancels a pending scheduled notification with [id]. Returns `true` when
  /// the native engine accepted the cancellation.
  Future<bool> cancelLocalNotification(String id) async {
    config;
    if (id.isEmpty) {
      _emitDeliveryError('cancel_local', 'invalid_id');
      return false;
    }
    try {
      await _platform.cancelLocalNotification(id);
    } catch (error) {
      _emitDeliveryError(
        'cancel_local',
        _platformErrorCode(error),
        notificationId: id,
      );
      return false;
    }
    _bus.emitNamed(
      NotificationManagerEventNames.notificationScheduleCanceled,
      notificationId: id,
      attributes: <String, Object?>{'scope': 'single'},
    );
    return true;
  }

  /// Cancels every pending local notification (and clears displayed NotificationManager
  /// local notifications) for this app.
  Future<bool> cancelAllLocalNotifications() async {
    config;
    try {
      await _platform.cancelAllLocalNotifications();
    } catch (error) {
      _emitDeliveryError('cancel_all_local', _platformErrorCode(error));
      return false;
    }
    _bus.emitNamed(
      NotificationManagerEventNames.notificationScheduleCanceled,
      attributes: <String, Object?>{'scope': 'all'},
    );
    return true;
  }

  /// Lists pending scheduled notifications, sorted by delivery time. Invalid or
  /// unreadable entries are skipped; failures return an empty list.
  Future<List<NotificationManagerPendingLocalNotification>>
  getPendingLocalNotifications() async {
    config;
    try {
      final List<Map<String, Object?>> raw = await _platform
          .getPendingLocalNotifications();
      final List<NotificationManagerPendingLocalNotification> result =
          <NotificationManagerPendingLocalNotification>[];
      for (final Map<String, Object?> entry in raw) {
        final Map<String, Object?>? payloadMap = _asStringMap(entry['payload']);
        if (payloadMap == null) continue;
        final NotifyParseResult parsed = NotifyPayloadParser.parse(
          payloadMap,
          options: _options,
        );
        final NotifyPayload? payload = parsed.payload;
        if (payload == null) continue;
        final Object? ms = entry['scheduled_at_ms'];
        final int millis = ms is int ? ms : (ms is num ? ms.toInt() : 0);
        result.add(
          NotificationManagerPendingLocalNotification(
            payload: payload,
            scheduledAt: DateTime.fromMillisecondsSinceEpoch(
              millis,
              isUtc: true,
            ),
          ),
        );
      }
      result.sort(
        (
          NotificationManagerPendingLocalNotification a,
          NotificationManagerPendingLocalNotification b,
        ) => a.scheduledAt.compareTo(b.scheduledAt),
      );
      return result;
    } catch (error) {
      _emitDeliveryError('pending_list', _platformErrorCode(error));
      return const <NotificationManagerPendingLocalNotification>[];
    }
  }

  // -------------------------------------------------------------------------
  // Android channels and badges
  // -------------------------------------------------------------------------

  /// Creates (or updates the description of) an Android notification channel.
  /// No-op on iOS. Returns `false` on native failure.
  Future<bool> createNotificationChannel(
    NotificationManagerNotificationChannel channel,
  ) async {
    config;
    try {
      await _platform.createNotificationChannel(channel);
      return true;
    } catch (error) {
      _emitDeliveryError('create_channel', _platformErrorCode(error));
      return false;
    }
  }

  /// Deletes an Android notification channel. No-op on iOS.
  Future<bool> deleteNotificationChannel(String id) async {
    config;
    try {
      await _platform.deleteNotificationChannel(id);
      return true;
    } catch (error) {
      _emitDeliveryError('delete_channel', _platformErrorCode(error));
      return false;
    }
  }

  /// Lists Android notification channels; always empty on iOS. Returns an empty
  /// list on native failure.
  Future<List<NotificationManagerNotificationChannel>>
  getNotificationChannels() async {
    config;
    try {
      return await _platform.getNotificationChannels();
    } catch (error) {
      _emitDeliveryError('get_channels', _platformErrorCode(error));
      return const <NotificationManagerNotificationChannel>[];
    }
  }

  /// Sets the app badge count. Negative values are rejected. On Android the
  /// count is stored and applied as the notification number (launcher icon
  /// badges are OEM-dependent); on iOS it sets the application icon badge.
  Future<bool> setBadgeCount(int count) async {
    config;
    if (count < 0 || count > NotificationManagerPayloadLimits.maxBadge) {
      _emitDeliveryError('set_badge', 'invalid_badge_count');
      return false;
    }
    try {
      await _platform.setBadgeCount(count);
      return true;
    } catch (error) {
      _emitDeliveryError('set_badge', _platformErrorCode(error));
      return false;
    }
  }

  /// Reads the app badge count stored by the SDK (0 when unavailable).
  Future<int> getBadgeCount() async {
    config;
    try {
      return await _platform.getBadgeCount();
    } catch (error) {
      _emitDeliveryError('get_badge', _platformErrorCode(error));
      return 0;
    }
  }

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------

  /// Registers a navigation adapter. Adapters are tried in registration order.
  /// Adapters may be registered before [configure]; they are attached during
  /// configuration.
  void addNavigationAdapter(NotificationManagerNavigationAdapter adapter) {
    final NotificationManagerNavigationManager? navigation = _navigation;
    if (navigation != null) {
      navigation.addAdapter(adapter);
      return;
    }
    if (!_pendingAdapters.contains(adapter)) {
      _pendingAdapters.add(adapter);
    }
  }

  /// Removes a previously registered navigation adapter.
  void removeNavigationAdapter(NotificationManagerNavigationAdapter adapter) {
    _pendingAdapters.remove(adapter);
    _navigation?.removeAdapter(adapter);
  }

  // -------------------------------------------------------------------------
  // Transport plumbing
  // -------------------------------------------------------------------------

  void _subscribeTransport(NotificationManagerPushTransport transport) {
    _transportSubs.add(
      transport.onTokenRefresh.listen(
        (String token) {
          if (token.isEmpty || token == _token) return;
          _token = token;
          _bus.emitNamed(
            NotificationManagerEventNames.tokenRefreshed,
            attributes: <String, Object?>{'token_length': token.length},
          );
        },
        onError: (Object error) {
          _emitDeliveryError('token', _errorCode(error));
        },
      ),
    );
    _transportSubs.add(
      transport.onMessage.listen(
        (Map<String, Object?> raw) {
          unawaited(_handleForegroundMessage(raw));
        },
        onError: (Object error) {
          _emitDeliveryError('message', _errorCode(error));
        },
      ),
    );
    _transportSubs.add(
      transport.onMessageOpenedApp.listen(
        (Map<String, Object?> raw) {
          unawaited(_handleRemoteOpen(raw, coldStart: false));
        },
        onError: (Object error) {
          _emitDeliveryError('message_opened', _errorCode(error));
        },
      ),
    );
  }

  Future<void> _handleForegroundMessage(Map<String, Object?> raw) async {
    final NotifyParseResult result = NotifyFcmCodec.payloadFromFcm(
      raw,
      options: _options,
    );
    final NotifyPayload? payload = result.payload;
    if (payload == null) {
      _emitDeliveryError('parse', result.firstError?.code ?? 'invalid_payload');
      return;
    }
    if (payload.isExpired(_clock())) {
      _emitDeliveryError(
        'expiry',
        NotificationManagerErrorCodes.payloadExpired,
        notificationId: payload.id,
      );
      return;
    }
    final NotificationManagerDeduplicator? dedup = _dedup;
    if (dedup != null && !dedup.checkAndMark('recv:${payload.id}')) return;

    _bus.emitNamed(
      NotificationManagerEventNames.notificationReceived,
      notificationId: payload.id,
      attributes: <String, Object?>{
        'source': 'fcm',
        'type': payload.type,
        'style': normalizeNotificationManagerInAppStyle(payload.effectiveStyle),
        'priority': payload.priority,
        'has_image': payload.image != null,
        'action_count': payload.actions.length,
        'warning_count': result.warnings.length,
      },
    );

    await _inbox!.addPayload(
      payload,
      source: NotificationManagerInboxSource.fcm,
    );

    final NotificationManagerInAppController? inApp = _inApp;
    final bool shownInApp = inApp != null && inApp.requestDisplay(payload);
    if (!shownInApp && _config!.showSystemNotificationInForeground) {
      await _showForegroundSystemNotification(payload);
    }
  }

  Future<void> _showForegroundSystemNotification(NotifyPayload payload) async {
    try {
      final NotificationManagerShowResult result = await _platform
          .showLocalNotification(<String, Object?>{'payload': payload.toMap()});
      if (result.displayed) {
        _bus.emitNamed(
          NotificationManagerEventNames.notificationDisplayed,
          notificationId: payload.id,
          attributes: <String, Object?>{
            'source': 'foreground_fallback',
            'style': 'system',
          },
        );
      } else if (result.error != null) {
        _emitDeliveryError(
          'show_local',
          result.error!,
          notificationId: payload.id,
        );
      }
    } catch (error) {
      _emitDeliveryError(
        'show_local',
        _platformErrorCode(error),
        notificationId: payload.id,
      );
    }
  }

  Future<void> _handleRemoteOpen(
    Map<String, Object?> raw, {
    required bool coldStart,
  }) async {
    final NotifyParseResult result = NotifyFcmCodec.payloadFromFcm(
      raw,
      options: _options,
    );
    final NotifyPayload? payload = result.payload;
    if (payload == null) {
      _emitDeliveryError('parse', result.firstError?.code ?? 'invalid_payload');
      return;
    }
    await _processClick(payload, via: 'remote', coldStart: coldStart);
  }

  Future<void> _handleNativeEvent(Map<String, Object?> event) async {
    switch (event['type']) {
      case 'notification_tap':
        final Map<String, Object?>? payloadMap = _asStringMap(event['payload']);
        if (payloadMap == null) {
          _emitDeliveryError('native_event', 'missing_payload');
          return;
        }
        final NotifyParseResult parsed = NotifyPayloadParser.parse(
          payloadMap,
          options: _options,
        );
        final NotifyPayload? payload = parsed.payload;
        if (payload == null) {
          _emitDeliveryError(
            'native_event',
            parsed.firstError?.code ?? 'invalid_payload',
            notificationId: event['notification_id'] is String
                ? event['notification_id'] as String
                : null,
          );
          return;
        }
        final Object? actionId = event['action_id'];
        await _processClick(
          payload,
          actionId: actionId is String && actionId.isNotEmpty ? actionId : null,
          via: event['from_local'] == true ? 'local' : 'remote',
          coldStart: event['cold_start'] == true,
        );
      case 'notification_dismissed':
        final String? id = event['notification_id'] is String
            ? event['notification_id'] as String
            : null;
        final bool fromLocal = event['from_local'] == true;
        if (id != null && _wasTappedRecently(id)) return;
        _bus.emitNamed(
          NotificationManagerEventNames.notificationDismissed,
          notificationId: id,
          attributes: <String, Object?>{
            'source': fromLocal ? 'local' : 'remote',
          },
        );
      case 'audio_state':
        final Map<String, Object?>? state = _asStringMap(event['state']);
        final NotificationManagerAudioController? audio = _audio;
        if (state != null && audio != null) {
          audio.handleNativeState(
            NotificationManagerAudioNativeState.fromMap(state),
          );
        }
    }
  }

  void _onInAppTap(NotificationManagerInAppMessage message) {
    unawaited(_processClick(message.payload, via: 'in_app', coldStart: false));
  }

  void _onInAppAction(
    NotificationManagerInAppMessage message,
    NotifyAction action,
  ) {
    unawaited(
      _processClick(
        message.payload,
        actionId: action.id,
        via: 'in_app',
        coldStart: false,
      ),
    );
  }

  /// Shared click pipeline for local taps, remote opens and in-app clicks.
  Future<void> _processClick(
    NotifyPayload payload, {
    String? actionId,
    required String via,
    required bool coldStart,
  }) async {
    final NotificationManagerDeduplicator? dedup = _dedup;
    if (dedup != null) {
      final String key = actionId == null
          ? 'click:${payload.id}'
          : 'click:${payload.id}:$actionId';
      if (!dedup.checkAndMark(key)) return;
    }
    _recordTap(payload.id);

    // Clicking a notification records it in the inbox and marks it read.
    try {
      await _inbox!.addPayload(
        payload,
        source: via == 'local'
            ? NotificationManagerInboxSource.local
            : NotificationManagerInboxSource.fcm,
      );
      await _inbox!.markRead(payload.id);
    } catch (_) {
      // Inbox failures never block click handling.
    }

    if (actionId != null) {
      _bus.emitNamed(
        NotificationManagerEventNames.notificationActionClicked,
        notificationId: payload.id,
        attributes: <String, Object?>{
          'source': via,
          'action_id': actionId,
          'cold_start': coldStart,
        },
      );
    } else if (coldStart) {
      _bus.emitNamed(
        NotificationManagerEventNames.notificationOpened,
        notificationId: payload.id,
        attributes: <String, Object?>{'source': via, 'cold_start': true},
      );
    } else {
      _bus.emitNamed(
        NotificationManagerEventNames.notificationClicked,
        notificationId: payload.id,
        attributes: <String, Object?>{'source': via, 'cold_start': false},
      );
    }

    final NotifyNavigation? target = _navigationTarget(payload, actionId);
    final NotificationManagerNavigationManager? navigation = _navigation;
    if (target != null && !target.isEmpty && navigation != null) {
      unawaited(
        navigation.dispatch(
          target,
          notificationId: payload.id,
          actionId: actionId,
        ),
      );
    }
  }

  NotifyNavigation? _navigationTarget(NotifyPayload payload, String? actionId) {
    if (actionId != null) {
      for (final NotifyAction action in payload.actions) {
        if (action.id == actionId) {
          return action.navigation ?? payload.navigation;
        }
      }
    }
    return payload.navigation;
  }

  void _recordTap(String id) {
    final DateTime now = _clock();
    _recentTaps[id] = now;
    if (_recentTaps.length > 100) {
      _recentTaps.removeWhere(
        (String _, DateTime at) => now.difference(at) > _tapDismissWindow,
      );
    }
  }

  bool _wasTappedRecently(String id) {
    final DateTime? at = _recentTaps[id];
    if (at == null) return false;
    if (_clock().difference(at) <= _tapDismissWindow) return true;
    _recentTaps.remove(id);
    return false;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  String? _validatePayload(NotifyPayload payload) {
    final NotifyParseResult result = NotifyPayloadParser.parse(
      payload.toMap(),
      options: _options,
    );
    if (result.payload != null) return null;
    return result.firstError?.code ?? 'invalid_payload';
  }

  T _require<T>(T? value, String name) {
    if (value == null) {
      throw StateError(
        'NotificationManager.$name is not available before configure() is called.',
      );
    }
    return value;
  }

  static Map<String, Object?>? _asStringMap(Object? value) {
    if (value is Map<String, Object?>) return value;
    if (value is Map) {
      final Map<String, Object?> result = <String, Object?>{};
      value.forEach((Object? key, Object? item) {
        if (key is String) result[key] = item;
      });
      return result;
    }
    return null;
  }

  static String _errorCode(Object error) {
    if (error is NotificationManagerTransportException) return error.code;
    if (error is PlatformException) return error.code;
    if (error is MissingPluginException) return 'native_unavailable';
    return error.runtimeType.toString();
  }

  static String _platformErrorCode(Object error) {
    if (error is PlatformException) return error.code;
    if (error is MissingPluginException) return 'native_unavailable';
    return error.runtimeType.toString();
  }

  void _emitDeliveryError(String stage, String code, {String? notificationId}) {
    _bus.emitNamed(
      NotificationManagerEventNames.notificationDeliveryError,
      notificationId: notificationId,
      attributes: <String, Object?>{'stage': stage, 'error_code': code},
    );
  }

  /// Releases subscriptions, controllers and resources. The instance cannot be
  /// configured again afterwards. Primarily intended for tests and hot restarts.
  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    for (final StreamSubscription<Object?> sub in _transportSubs) {
      await sub.cancel();
    }
    _transportSubs.clear();
    await _nativeEventSub?.cancel();
    _nativeEventSub = null;
    await _fiam.detach();
    _inApp?.dispose();
    _audio?.dispose();
    _navigation?.dispose();
    _inbox?.dispose();
    _pendingAdapters.clear();
    _recentTaps.clear();
    _config = null;
    _configured = false;
    _transportReady = false;
  }
}
