import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart'
    show NotificationManagerPermissionStatus;

import 'transport.dart';

/// [NotificationManagerPushTransport] backed by FlutterFire Cloud Messaging.
///
/// * [initialize] calls `Firebase.initializeApp()` when no default app exists
///   yet and disables the iOS foreground presentation options so foreground
///   messages reach NotificationManager instead of being drawn twice.
/// * All Firebase failures are converted into [NotificationManagerTransportException]s;
///   NotificationManager reports them as `notification_delivery_error` events and keeps
///   working without push.
/// * Configure your own [options] only if you do not ship
///   `google-services.json` / `GoogleService-Info.plist` (or a
///   `FirebaseOptions` from `flutterfire configure`).
class FirebaseMessagingTransport implements NotificationManagerPushTransport {
  FirebaseMessagingTransport({this._options});

  final FirebaseOptions? _options;

  @override
  Future<void> initialize() async {
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: _options);
      }
    } on FirebaseException catch (error) {
      throw NotificationManagerTransportException('firebase_init', error.code);
    } catch (error) {
      throw NotificationManagerTransportException(
        'firebase_init',
        error.runtimeType.toString(),
      );
    }
    try {
      // Foreground pushes are presented by NotificationManager (custom in-app UI or an
      // optional foreground system notification), never by the Firebase SDK.
      await FirebaseMessaging.instance
          .setForegroundNotificationPresentationOptions(
            alert: false,
            badge: false,
            sound: false,
          );
    } on FirebaseException catch (error) {
      throw NotificationManagerTransportException('firebase_init', error.code);
    } catch (error) {
      throw NotificationManagerTransportException(
        'firebase_init',
        error.runtimeType.toString(),
      );
    }
  }

  @override
  Future<String?> getToken() async {
    // `getToken` is deprecated in firebase_messaging 17.x in favour of
    // `register()` + `onRegistered`, but it remains the simplest direct way to
    // read the current registration token. Keep using it until the migration.
    try {
      // ignore: deprecated_member_use
      return await FirebaseMessaging.instance.getToken();
    } on FirebaseException catch (error) {
      throw NotificationManagerTransportException('token', error.code);
    } catch (error) {
      throw NotificationManagerTransportException(
        'token',
        error.runtimeType.toString(),
      );
    }
  }

  @override
  Stream<String> get onTokenRefresh =>
      // ignore: deprecated_member_use
      FirebaseMessaging.instance.onTokenRefresh;

  @override
  Stream<Map<String, Object?>> get onMessage =>
      FirebaseMessaging.onMessage.map<Map<String, Object?>>(remoteMessageToMap);

  @override
  Stream<Map<String, Object?>> get onMessageOpenedApp => FirebaseMessaging
      .onMessageOpenedApp
      .map<Map<String, Object?>>(remoteMessageToMap);

  @override
  Future<Map<String, Object?>?> getInitialMessage() async {
    try {
      final RemoteMessage? message = await FirebaseMessaging.instance
          .getInitialMessage();
      return message == null ? null : remoteMessageToMap(message);
    } on FirebaseException catch (error) {
      throw NotificationManagerTransportException(
        'initial_message',
        error.code,
      );
    } catch (error) {
      throw NotificationManagerTransportException(
        'initial_message',
        error.runtimeType.toString(),
      );
    }
  }

  @override
  Future<NotificationManagerPermissionStatus> requestPermission() async {
    try {
      final NotificationSettings settings = await FirebaseMessaging.instance
          .requestPermission(
            alert: true,
            badge: true,
            sound: true,
            provisional: false,
          );
      switch (settings.authorizationStatus) {
        case AuthorizationStatus.authorized:
          return NotificationManagerPermissionStatus.granted;
        case AuthorizationStatus.provisional:
          return NotificationManagerPermissionStatus.provisional;
        case AuthorizationStatus.denied:
          return NotificationManagerPermissionStatus.denied;
        case AuthorizationStatus.notDetermined:
          return NotificationManagerPermissionStatus.notDetermined;
        case AuthorizationStatus.deniedPermanently:
          return NotificationManagerPermissionStatus.denied;
      }
    } on FirebaseException catch (error) {
      throw NotificationManagerTransportException('permission', error.code);
    } catch (error) {
      throw NotificationManagerTransportException(
        'permission',
        error.runtimeType.toString(),
      );
    }
  }

  @override
  Future<void> dispose() async {}
}

/// Converts a FlutterFire [RemoteMessage] into the raw map shape consumed by
/// `NotifyFcmCodec.payloadFromFcm`. The React Native transport produces the
/// same shape from RNFirebase's `RemoteMessage`.
Map<String, Object?> remoteMessageToMap(RemoteMessage message) {
  final RemoteNotification? notification = message.notification;
  return <String, Object?>{
    'messageId': message.messageId,
    'from': message.from,
    'collapseKey': message.collapseKey,
    'sentTime': message.sentTime?.millisecondsSinceEpoch,
    'data': Map<String, Object?>.from(message.data),
    'notification': notification == null
        ? null
        : <String, Object?>{
            'title': notification.title,
            'body': notification.body,
            'android': notification.android == null
                ? null
                : <String, Object?>{
                    'imageUrl': notification.android?.imageUrl,
                    'channelId': notification.android?.channelId,
                  },
            'apple': notification.apple == null
                ? null
                : <String, Object?>{'imageUrl': notification.apple?.imageUrl},
          },
  };
}
