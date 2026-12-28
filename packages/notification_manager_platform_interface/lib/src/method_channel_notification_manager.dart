import 'dart:async';

import 'package:flutter/services.dart';

import 'notification_manager_platform.dart';
import 'types.dart';

/// Default [NotificationManagerPlatform]: talks to the native engines through the method
/// channel `dev.notificationmanager/sdk` and receives asynchronous events on
/// `dev.notificationmanager/events`.
class MethodChannelNotificationManager extends NotificationManagerPlatform {
  MethodChannelNotificationManager({
    MethodChannel? methodChannel,
    EventChannel? eventChannel,
  }) : _methodChannel = methodChannel ?? const MethodChannel(methodChannelName),
       _eventChannel = eventChannel ?? const EventChannel(eventChannelName) {
    _events = StreamController<Map<String, Object?>>.broadcast(
      onListen: _flushPending,
    );
  }

  static const String methodChannelName = 'dev.notificationmanager/sdk';
  static const String eventChannelName = 'dev.notificationmanager/events';

  final MethodChannel _methodChannel;
  final EventChannel _eventChannel;

  StreamSubscription<Object?>? _nativeSubscription;
  late final StreamController<Map<String, Object?>> _events;
  final List<Map<String, Object?>> _pending = <Map<String, Object?>>[];

  /// Upper bound for events that arrive before the SDK starts listening.
  static const int _maxPendingEvents = 64;

  void _ensureSubscribed() {
    if (_nativeSubscription != null) return;
    _nativeSubscription = _eventChannel.receiveBroadcastStream().listen(
      (Object? raw) {
        final map = asStringMap(raw);
        if (map == null) return;
        if (_events.hasListener) {
          _events.add(map);
        } else {
          if (_pending.length >= _maxPendingEvents) _pending.removeAt(0);
          _pending.add(map);
        }
      },
      onError: (Object error) {
        // Event channel errors (for example the native side not being
        // registered) must never crash the app.
        assert(() {
          // ignore: avoid_print
          print('NotificationManager: native event channel error: $error');
          return true;
        }());
      },
      cancelOnError: false,
    );
  }

  void _flushPending() {
    if (_pending.isEmpty) return;
    final queued = List<Map<String, Object?>>.of(_pending);
    _pending.clear();
    scheduleMicrotask(() {
      for (final event in queued) {
        if (!_events.isClosed) _events.add(event);
      }
    });
  }

  Future<T?> _invoke<T>(String method, [Object? arguments]) async {
    final result = await _methodChannel.invokeMethod<Object?>(
      method,
      arguments,
    );
    return result is T ? result : null;
  }

  @override
  Future<void> initialize(Map<String, Object?> config) async {
    _ensureSubscribed();
    await _methodChannel.invokeMethod<void>('initialize', config);
  }

  @override
  Future<NotificationManagerPermissionStatus> requestPermission() async {
    final result = await _invoke<String>('requestPermission');
    return NotificationManagerPermissionStatus.fromWire(result);
  }

  @override
  Future<NotificationManagerPermissionStatus> getPermissionStatus() async {
    final result = await _invoke<String>('getPermissionStatus');
    return NotificationManagerPermissionStatus.fromWire(result);
  }

  @override
  Future<void> openNotificationSettings() async {
    await _methodChannel.invokeMethod<void>('openNotificationSettings');
  }

  @override
  Future<NotificationManagerShowResult> showLocalNotification(
    Map<String, Object?> request,
  ) async {
    final raw = await _invoke<Object?>('showLocalNotification', request);
    final map = asStringMap(raw);
    if (map == null) {
      return const NotificationManagerShowResult(
        displayed: false,
        error: 'invalid_native_response',
      );
    }
    return NotificationManagerShowResult.fromMap(map);
  }

  @override
  Future<void> scheduleLocalNotification(Map<String, Object?> request) async {
    await _methodChannel.invokeMethod<void>(
      'scheduleLocalNotification',
      request,
    );
  }

  @override
  Future<void> cancelLocalNotification(String id) async {
    await _methodChannel.invokeMethod<void>(
      'cancelLocalNotification',
      <String, Object?>{'id': id},
    );
  }

  @override
  Future<void> cancelAllLocalNotifications() async {
    await _methodChannel.invokeMethod<void>('cancelAllLocalNotifications');
  }

  @override
  Future<List<Map<String, Object?>>> getPendingLocalNotifications() async {
    final raw = await _invoke<Object?>('getPendingLocalNotifications');
    return asMapList(raw);
  }

  @override
  Future<void> createNotificationChannel(
    NotificationManagerNotificationChannel channel,
  ) async {
    await _methodChannel.invokeMethod<void>(
      'createNotificationChannel',
      channel.toMap(),
    );
  }

  @override
  Future<void> deleteNotificationChannel(String id) async {
    await _methodChannel.invokeMethod<void>(
      'deleteNotificationChannel',
      <String, Object?>{'id': id},
    );
  }

  @override
  Future<List<NotificationManagerNotificationChannel>>
  getNotificationChannels() async {
    final raw = await _invoke<Object?>('getNotificationChannels');
    return asMapList(raw)
        .map(NotificationManagerNotificationChannel.fromMap)
        .toList(growable: false);
  }

  @override
  Future<void> setBadgeCount(int count) async {
    await _methodChannel.invokeMethod<void>('setBadgeCount', <String, Object?>{
      'count': count,
    });
  }

  @override
  Future<int> getBadgeCount() async {
    final raw = await _invoke<Object?>('getBadgeCount');
    if (raw is int) return raw;
    if (raw is num) return raw.toInt();
    return 0;
  }

  @override
  Future<Map<String, Object?>?> getInitialNotification() async {
    final raw = await _invoke<Object?>('getInitialNotification');
    return asStringMap(raw);
  }

  Future<NotificationManagerAudioNativeState> _audio(
    String method, [
    Object? args,
  ]) async {
    final raw =
        asStringMap(await _invoke<Object?>(method, args)) ??
        const <String, Object?>{};
    return NotificationManagerAudioNativeState.fromMap(raw);
  }

  @override
  Future<NotificationManagerAudioNativeState> audioPlay(
    Map<String, Object?> request,
  ) => _audio('audioPlay', request);

  @override
  Future<NotificationManagerAudioNativeState> audioPause() =>
      _audio('audioPause');

  @override
  Future<NotificationManagerAudioNativeState> audioResume() =>
      _audio('audioResume');

  @override
  Future<NotificationManagerAudioNativeState> audioStop() =>
      _audio('audioStop');

  @override
  Future<NotificationManagerAudioNativeState> audioSeek(int positionMs) =>
      _audio('audioSeek', <String, Object?>{'position_ms': positionMs});

  @override
  Future<NotificationManagerAudioNativeState> audioGetState() =>
      _audio('audioGetState');

  @override
  Stream<Map<String, Object?>> get events {
    _ensureSubscribed();
    return _events.stream;
  }

  /// Releases the native event subscription. Primarily for tests.
  Future<void> dispose() async {
    await _nativeSubscription?.cancel();
    _nativeSubscription = null;
    await _events.close();
  }
}
