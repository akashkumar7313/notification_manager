import 'package:notification_manager_protocol/notification_manager_protocol.dart';

/// A message currently shown (or waiting to be shown) by the custom in-app UI.
class NotificationManagerInAppMessage {
  NotificationManagerInAppMessage({
    required this.entryId,
    required this.payload,
    required this.style,
    required this.position,
    required this.duration,
    required this.dismissible,
    required this.enqueuedAt,
  });

  /// Monotonic id unique to this queued entry. Used as the widget key so two
  /// consecutive notifications with the same payload still animate.
  final int entryId;

  final NotifyPayload payload;

  /// Resolved built-in style ([NotificationManagerStyles]). Unknown requested styles fall
  /// back to [NotificationManagerStyles.card].
  final String style;

  /// `top` or `bottom`; ignored by the modal styles (promo, image, fullscreen).
  final String position;

  /// Auto-dismiss delay. [Duration.zero] keeps the message until the user
  /// interacts with it or the app dismisses it programmatically.
  final Duration duration;

  /// Whether the user may dismiss the message (close button, swipe, barrier).
  final bool dismissible;

  /// When the payload was accepted by the controller.
  final DateTime enqueuedAt;

  /// Modal styles render a dimmed barrier and block the app behind them.
  bool get isModal =>
      style == NotificationManagerStyles.promo ||
      style == NotificationManagerStyles.image ||
      style == NotificationManagerStyles.fullscreen;

  @override
  String toString() =>
      'NotificationManagerInAppMessage(#$entryId, id: ${payload.id}, style: $style)';
}

/// Why an in-app message stopped being shown.
enum NotificationManagerInAppDismissReason {
  /// Close button, swipe or barrier tap.
  user,

  /// Auto-dismiss timer elapsed.
  timeout,

  /// The user tapped the notification body.
  tap,

  /// The user selected one of the action buttons.
  action,

  /// Removed by the host application.
  programmatic,
}

/// Maps a requested style string to a style the built-in UI can render.
/// Unknown styles fall back to [NotificationManagerStyles.card].
String normalizeNotificationManagerInAppStyle(String? style) {
  if (style == null) {
    return NotificationManagerStyles.card;
  }
  if (style == NotificationManagerStyles.none) {
    return NotificationManagerStyles.none;
  }
  return NotificationManagerStyles.all.contains(style)
      ? style
      : NotificationManagerStyles.card;
}
