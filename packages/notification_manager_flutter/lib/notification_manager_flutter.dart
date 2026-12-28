/// NotificationManager Flutter SDK.
///
/// Universal notifications for Flutter: push (Firebase Cloud Messaging),
/// local notifications, custom in-app UI, inbox, navigation, events and audio
/// notifications. Native display is owned by the Kotlin (Android) and Swift
/// (iOS) engines in `notification_manager_platform_interface`.
///
/// ```dart
/// import 'package:notification_manager_flutter/notification_manager_flutter.dart';
///
/// await NotificationManager.instance.configure(NotificationManagerConfig(
///   appName: 'MyApp',
///   firebaseEnabled: true,
///   autoRequestPermission: true,
///   showSystemNotificationInForeground: true,
/// ));
///
/// // Listen to all SDK events.
/// NotificationManager.instance.events.listen((event) {
///   print(event);
/// });
///
/// // Show a local notification.
/// await NotificationManager.instance.showLocalNotification(NotifyPayload(
///   id: 'welcome_1',
///   type: NotificationManagerTypes.system,
///   title: 'Welcome',
///   body: 'Thanks for installing Notification Manager',
/// ));
///
/// // Request push permission + register for FCM.
/// await NotificationManager.instance.requestPermission();
/// print(NotificationManager.instance.deviceToken);
/// ```
library;

export 'src/notification_manager.dart';
export 'src/config.dart';
export 'src/dedup.dart';
export 'src/events.dart';
export 'src/audio/audio_controller.dart';
export 'src/in_app/in_app_controller.dart';
export 'src/in_app/in_app_host.dart';
export 'src/in_app/in_app_message.dart';
export 'src/in_app/in_app_theme.dart';
export 'src/in_app/in_app_widgets.dart';
export 'src/inbox/inbox_manager.dart';
export 'src/inbox/inbox_store.dart';
export 'src/inbox/inbox_sync.dart';
export 'src/navigation/navigation_adapter.dart';
export 'src/navigation/navigation_manager.dart';
export 'src/navigation/navigator_adapter.dart';
export 'src/push/transport.dart';
export 'src/push/firebase_messaging_transport.dart';
export 'src/push/fiam.dart';
export 'package:notification_manager_protocol/notification_manager_protocol.dart';
export 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart';
