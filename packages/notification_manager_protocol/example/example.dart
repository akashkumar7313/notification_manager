import 'package:notification_manager_protocol/notification_manager_protocol.dart';

void main() {
  final result = NotifyPayloadParser.parse({
    'id': 'order_2481',
    'type': NotificationManagerTypes.order,
    'title': 'Order shipped',
    'body': 'Your order is on the way',
    'navigation': {'route': '/orders/2481'},
  });

  final payload = result.payload;
  if (payload == null) {
    for (final issue in result.errors) {
      print('${issue.code} at ${issue.path}: ${issue.message}');
    }
    return;
  }

  for (final warning in result.warnings) {
    print('warning: ${warning.code} at ${warning.path}');
  }

  final message = NotifyFcmCodec.toFcmMessage(
    payload,
    token: 'device-token',
  );
  print(message);
}
