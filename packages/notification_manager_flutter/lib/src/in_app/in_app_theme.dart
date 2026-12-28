import 'package:flutter/material.dart'; // ignore: deprecated_member_use

/// Animation styles available for the custom in-app notification host.
enum NotificationManagerInAppAnimationType { slide, fade, scale, none }

/// Animation settings for showing and hiding custom in-app notifications.
class NotificationManagerInAppAnimationConfig {
  const NotificationManagerInAppAnimationConfig({
    this.type = NotificationManagerInAppAnimationType.slide,
    this.duration = const Duration(milliseconds: 260),
    this.curve = Curves.easeOutCubic,
  });

  final NotificationManagerInAppAnimationType type;
  final Duration duration;
  final Curve curve;
}

/// Visual theme for the built-in in-app notification styles.
///
/// Every colour, text style, radius, margin and image setting can be
/// overridden. [buttonStyle] and [destructiveButtonStyle] are merged on top of
/// the SDK's default button styling, so themes only need to specify the
/// properties they want to change.
class NotificationManagerInAppTheme {
  const NotificationManagerInAppTheme({
    this.backgroundColor = const Color(0xFFFFFFFF),
    this.secondaryBackgroundColor = const Color(0xFFF3F4F6),
    this.accentColor = const Color(0xFF2563EB),
    this.onAccentColor = const Color(0xFFFFFFFF),
    this.textColor = const Color(0xFF111827),
    this.secondaryTextColor = const Color(0xFF4B5563),
    this.closeButtonColor = const Color(0xFF6B7280),
    this.destructiveColor = const Color(0xFFDC2626),
    this.successColor = const Color(0xFF16A34A),
    this.warningColor = const Color(0xFFD97706),
    this.borderColor = const Color(0xFFE5E7EB),
    this.barrierColor = const Color(0x99000000),
    this.borderRadius = 16.0,
    this.elevation = 10.0,
    this.margin = const EdgeInsets.all(12.0),
    this.maxWidth = 560.0,
    this.fontFamily,
    this.titleTextStyle,
    this.bodyTextStyle,
    this.actionTextStyle,
    this.buttonStyle,
    this.destructiveButtonStyle,
    this.imageHeight = 160.0,
    this.imageFit = BoxFit.cover,
    this.closeIcon = Icons.close,
    this.closeIconSize = 20.0,
    this.actionSpacing = 8.0,
  });

  /// A dark variant matching the default layout.
  static const NotificationManagerInAppTheme dark =
      NotificationManagerInAppTheme(
        backgroundColor: Color(0xFF111827),
        secondaryBackgroundColor: Color(0xFF1F2937),
        accentColor: Color(0xFF60A5FA),
        onAccentColor: Color(0xFF0B1220),
        textColor: Color(0xFFF9FAFB),
        secondaryTextColor: Color(0xFFD1D5DB),
        closeButtonColor: Color(0xFF9CA3AF),
        borderColor: Color(0xFF374151),
        barrierColor: Color(0xB3000000),
      );

  final Color backgroundColor;
  final Color secondaryBackgroundColor;
  final Color accentColor;
  final Color onAccentColor;
  final Color textColor;
  final Color secondaryTextColor;
  final Color closeButtonColor;
  final Color destructiveColor;
  final Color successColor;
  final Color warningColor;
  final Color borderColor;
  final Color barrierColor;
  final double borderRadius;
  final double elevation;
  final EdgeInsets margin;
  final double maxWidth;
  final String? fontFamily;
  final TextStyle? titleTextStyle;
  final TextStyle? bodyTextStyle;
  final TextStyle? actionTextStyle;
  final ButtonStyle? buttonStyle;
  final ButtonStyle? destructiveButtonStyle;
  final double imageHeight;
  final BoxFit imageFit;
  final IconData closeIcon;
  final double closeIconSize;
  final double actionSpacing;

  /// Title style: theme defaults, overridden by [titleTextStyle] and
  /// [fontFamily].
  TextStyle titleStyle() => TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w700,
    height: 1.25,
    color: textColor,
    fontFamily: fontFamily,
  ).merge(titleTextStyle);

  TextStyle bodyStyle() => TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w400,
    height: 1.35,
    color: secondaryTextColor,
    fontFamily: fontFamily,
  ).merge(bodyTextStyle);

  TextStyle actionStyle() => TextStyle(
    fontSize: 13,
    fontWeight: FontWeight.w600,
    color: onAccentColor,
    fontFamily: fontFamily,
  ).merge(actionTextStyle);

  /// Default filled-button style for action buttons. [destructive] swaps the
  /// accent colour and merges [destructiveButtonStyle].
  ButtonStyle resolvedButtonStyle({bool destructive = false}) {
    final base = FilledButton.styleFrom(
      backgroundColor: destructive ? destructiveColor : accentColor,
      foregroundColor: onAccentColor,
      textStyle: actionStyle(),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      minimumSize: const Size(0, 36),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    );
    return base.merge(destructive ? destructiveButtonStyle : buttonStyle);
  }

  /// Text-only button style used by the `material` style.
  ButtonStyle textButtonStyle() {
    final base = TextButton.styleFrom(
      foregroundColor: accentColor,
      textStyle: actionStyle().copyWith(color: accentColor),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      minimumSize: const Size(0, 34),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
    );
    return base.merge(buttonStyle);
  }
}

/// The default icon for a built-in icon key. Unknown keys fall back to a bell.
IconData notificationManagerIconFor(String? key) {
  switch (key) {
    case 'order':
      return Icons.shopping_bag_rounded;
    case 'chat':
      return Icons.chat_bubble_rounded;
    case 'promo':
      return Icons.local_offer_rounded;
    case 'system':
      return Icons.notifications_rounded;
    case 'info':
      return Icons.info_rounded;
    case 'warning':
      return Icons.warning_amber_rounded;
    case 'success':
      return Icons.check_circle_rounded;
    case 'error':
      return Icons.error_rounded;
    default:
      return Icons.notifications_active_rounded;
  }
}

/// Colour paired with a built-in icon key.
Color notificationManagerIconColorFor(
  String? key,
  NotificationManagerInAppTheme theme,
) {
  switch (key) {
    case 'success':
      return theme.successColor;
    case 'warning':
      return theme.warningColor;
    case 'error':
      return theme.destructiveColor;
    default:
      return theme.accentColor;
  }
}
