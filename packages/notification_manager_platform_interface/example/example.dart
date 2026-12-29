import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart';

void main() {
  // Apps normally use `notification_manager_flutter` instead of this package.
  // The platform interface is exposed for custom platform implementations.
  // ignore: avoid_print
  print(NotificationManagerPlatform.instance.runtimeType);
}
