import 'package:flutter/material.dart';
import 'package:notification_manager_sdk/notification_manager_sdk.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  await NotificationManager.instance.configure(
    const NotificationManagerConfig(
      appName: 'Notification Manager Example',
      firebaseEnabled: false,
      autoRequestPermission: false,
    ),
  );

  NotificationManager.instance.events.listen((event) {
    debugPrint('${event.name} ${event.attributes}');
  });

  runApp(
    MaterialApp(
      builder: (context, child) => NotificationManagerInAppHost(
        controller: NotificationManager.instance.inApp,
        child: child ?? const SizedBox.shrink(),
      ),
      home: const ExamplePage(),
    ),
  );
}

class ExamplePage extends StatelessWidget {
  const ExamplePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notification Manager')),
      body: Center(
        child: FilledButton(
          onPressed: () async {
            final payload = NotifyPayloadParser.parse({
              'id': 'welcome_${DateTime.now().millisecondsSinceEpoch}',
              'type': NotificationManagerTypes.system,
              'title': 'Welcome 👋',
              'body': 'Local notifications are working',
            }).payload;
            if (payload != null) {
              await NotificationManager.instance
                  .showLocalNotification(payload);
            }
          },
          child: const Text('Show local notification'),
        ),
      ),
    );
  }
}
