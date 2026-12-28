import 'package:flutter/material.dart'; // ignore: deprecated_member_use
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../config.dart';
import 'in_app_message.dart';
import 'in_app_theme.dart';

/// Builds the styled content for one in-app message.
///
/// The host (`NotificationManagerInAppHost`) is responsible for placement, animation,
/// barrier, safe areas and max-width constraints. This function returns the
/// card itself; for [NotificationManagerStyles.fullscreen] it returns a full-bleed
/// surface that expands to the available space.
///
/// Unknown styles fall back to [NotificationManagerStyles.card].
Widget buildNotificationManagerInAppContent({
  required BuildContext context,
  required NotificationManagerInAppMessage message,
  required NotificationManagerInAppConfig config,
  required NotificationManagerInAppActions actions,
}) {
  switch (message.style) {
    case NotificationManagerStyles.minimal:
      return _MinimalStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.material:
      return _MaterialStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.promo:
      return _PromoStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.image:
      return _ImageStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.fullscreen:
      return _FullscreenStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.chat:
      return _ChatStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.order:
      return _OrderStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
    case NotificationManagerStyles.card:
    default:
      return _CardStyle(
        context: context,
        message: message,
        config: config,
        actions: actions,
      );
  }
}

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

Widget _iconBubble(
  BuildContext context,
  NotificationManagerInAppConfig config,
  String? iconKey,
  double size, {
  bool useAccent = false,
}) {
  final theme = config.theme;
  final Color fg = useAccent
      ? theme.onAccentColor
      : notificationManagerIconColorFor(iconKey, theme);
  final Color bg = useAccent ? theme.accentColor : fg.withValues(alpha: 0.14);
  final Widget icon = config.iconBuilder != null
      ? config.iconBuilder!(context, iconKey ?? 'system', size * 0.55)
      : Icon(notificationManagerIconFor(iconKey), size: size * 0.55, color: fg);
  return Container(
    width: size,
    height: size,
    alignment: Alignment.center,
    decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
    child: icon,
  );
}

Widget _closeButton(
  NotificationManagerInAppTheme theme,
  VoidCallback onTap, {
  Color? background,
  Color? iconColor,
  double size = 30,
}) {
  return Semantics(
    button: true,
    label: 'Dismiss notification',
    child: InkWell(
      onTap: onTap,
      customBorder: const CircleBorder(),
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: background, shape: BoxShape.circle),
        child: Icon(
          theme.closeIcon,
          size: theme.closeIconSize,
          color: iconColor ?? theme.closeButtonColor,
        ),
      ),
    ),
  );
}

Widget _image(
  BuildContext context,
  NotificationManagerInAppConfig config,
  String url, {
  required double height,
  BoxFit? fit,
}) {
  final theme = config.theme;
  final BoxFit resolvedFit = fit ?? theme.imageFit;
  if (config.imageBuilder != null) {
    return SizedBox(
      height: height,
      width: double.infinity,
      child: config.imageBuilder!(context, url, resolvedFit),
    );
  }
  final Widget fallback = Container(
    height: height,
    width: double.infinity,
    color: theme.secondaryBackgroundColor,
    alignment: Alignment.center,
    child: Icon(
      Icons.image_not_supported_outlined,
      color: theme.closeButtonColor,
      size: 28,
    ),
  );
  return Image.network(
    url,
    height: height,
    width: double.infinity,
    fit: resolvedFit,
    errorBuilder:
        (BuildContext context, Object error, StackTrace? stackTrace) =>
            fallback,
    loadingBuilder:
        (BuildContext context, Widget child, ImageChunkEvent? progress) {
          if (progress == null) return child;
          return Container(
            height: height,
            width: double.infinity,
            color: theme.secondaryBackgroundColor,
            alignment: Alignment.center,
            child: SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: theme.accentColor,
              ),
            ),
          );
        },
  );
}

Widget _filledActionButton(
  BuildContext context,
  NotificationManagerInAppConfig config,
  NotificationManagerInAppActions actions,
  NotifyAction action, {
  double? height,
}) {
  final theme = config.theme;
  final Widget button = FilledButton(
    style: theme.resolvedButtonStyle(destructive: action.destructive),
    onPressed: () => actions.selectAction(action.id),
    child: Text(action.title, maxLines: 1, overflow: TextOverflow.ellipsis),
  );
  if (height == null) return button;
  return SizedBox(height: height, width: double.infinity, child: button);
}

Widget _textActionButton(
  BuildContext context,
  NotificationManagerInAppConfig config,
  NotificationManagerInAppActions actions,
  NotifyAction action,
) {
  final theme = config.theme;
  final Color color = action.destructive
      ? theme.destructiveColor
      : theme.accentColor;
  final ButtonStyle style = theme.textButtonStyle().copyWith(
    foregroundColor: WidgetStatePropertyAll<Color>(color),
    textStyle: WidgetStatePropertyAll<TextStyle>(
      theme.actionStyle().copyWith(color: color),
    ),
  );
  return TextButton(
    style: style,
    onPressed: () => actions.selectAction(action.id),
    child: Text(action.title, maxLines: 1, overflow: TextOverflow.ellipsis),
  );
}

/// Right-aligned wrap of filled buttons for the payload actions.
Widget _actionRow(
  BuildContext context,
  NotificationManagerInAppConfig config,
  NotificationManagerInAppMessage message,
  NotificationManagerInAppActions actions, {
  bool textStyle = false,
}) {
  final List<NotifyAction> actionList = message.payload.actions;
  if (actionList.isEmpty) return const SizedBox.shrink();
  final theme = config.theme;
  return Padding(
    padding: const EdgeInsets.only(top: 10),
    child: SizedBox(
      width: double.infinity,
      child: Wrap(
        alignment: WrapAlignment.end,
        spacing: theme.actionSpacing,
        runSpacing: 6,
        children: <Widget>[
          for (final NotifyAction action in actionList)
            if (textStyle)
              _textActionButton(context, config, actions, action)
            else
              _filledActionButton(context, config, actions, action),
        ],
      ),
    ),
  );
}

String _iconKeyFor(NotifyPayload payload, String fallback) =>
    payload.icon ?? fallback;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

class _MinimalStyle extends StatelessWidget {
  const _MinimalStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation,
      shadowColor: const Color(0x40000000),
      borderRadius: BorderRadius.circular(theme.borderRadius),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: actions.tap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
          child: Row(
            children: <Widget>[
              _iconBubble(
                context,
                config,
                _iconKeyFor(payload, payload.type),
                34,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      payload.title,
                      style: theme.titleStyle().copyWith(fontSize: 14),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 1),
                    Text(
                      payload.body,
                      style: theme.bodyStyle().copyWith(fontSize: 13),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              if (message.dismissible) ...<Widget>[
                const SizedBox(width: 4),
                _closeButton(theme, actions.dismiss, size: 28),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _MaterialStyle extends StatelessWidget {
  const _MaterialStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation,
      shadowColor: const Color(0x40000000),
      borderRadius: BorderRadius.circular(theme.borderRadius),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 10, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: _iconBubble(
                    context,
                    config,
                    _iconKeyFor(payload, payload.type),
                    36,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        payload.title,
                        style: theme.titleStyle(),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 3),
                      Text(
                        payload.body,
                        style: theme.bodyStyle(),
                        maxLines: 4,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                if (message.dismissible) _closeButton(theme, actions.dismiss),
              ],
            ),
            if (payload.actions.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2, right: 4),
                child: _actionRow(
                  context,
                  config,
                  message,
                  actions,
                  textStyle: true,
                ),
              )
            else
              const SizedBox(height: 4),
          ],
        ),
      ),
    );
  }
}

class _CardStyle extends StatelessWidget {
  const _CardStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    final String? image = payload.image;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation,
      shadowColor: const Color(0x40000000),
      borderRadius: BorderRadius.circular(theme.borderRadius),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (image != null)
            _image(context, config, image, height: theme.imageHeight),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: _iconBubble(
                        context,
                        config,
                        _iconKeyFor(payload, payload.type),
                        36,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(
                            payload.title,
                            style: theme.titleStyle(),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 3),
                          Text(
                            payload.body,
                            style: theme.bodyStyle(),
                            maxLines: 5,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    if (message.dismissible)
                      _closeButton(theme, actions.dismiss),
                  ],
                ),
                if (payload.actions.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(right: 4),
                    child: _actionRow(context, config, message, actions),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PromoStyle extends StatelessWidget {
  const _PromoStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    final String? image = payload.image;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation + 6,
      shadowColor: const Color(0x66000000),
      borderRadius: BorderRadius.circular(theme.borderRadius + 4),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (image != null)
            Stack(
              children: <Widget>[
                _image(context, config, image, height: theme.imageHeight + 24),
                if (message.dismissible)
                  Positioned(
                    top: 8,
                    right: 8,
                    child: _closeButton(
                      theme,
                      actions.dismiss,
                      background: const Color(0x73000000),
                      iconColor: const Color(0xFFFFFFFF),
                      size: 34,
                    ),
                  ),
              ],
            ),
          Padding(
            padding: EdgeInsets.fromLTRB(18, image == null ? 16 : 16, 12, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (image == null)
                  Row(
                    children: <Widget>[
                      _iconBubble(
                        context,
                        config,
                        _iconKeyFor(payload, NotificationManagerStyles.promo),
                        44,
                      ),
                      const Spacer(),
                      if (message.dismissible)
                        _closeButton(theme, actions.dismiss),
                    ],
                  ),
                if (image == null) const SizedBox(height: 12),
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        payload.title,
                        style: theme.titleStyle().copyWith(fontSize: 19),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 6),
                      Text(
                        payload.body,
                        style: theme.bodyStyle(),
                        maxLines: 6,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                if (payload.actions.isNotEmpty)
                  _actionRow(context, config, message, actions),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ImageStyle extends StatelessWidget {
  const _ImageStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    final String? image = payload.image;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation + 6,
      shadowColor: const Color(0x66000000),
      borderRadius: BorderRadius.circular(theme.borderRadius + 4),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Stack(
            children: <Widget>[
              if (image != null)
                _image(context, config, image, height: theme.imageHeight + 60)
              else
                Container(
                  height: 132,
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: <Color>[
                        theme.accentColor,
                        theme.accentColor.withValues(alpha: 0.72),
                      ],
                    ),
                  ),
                  alignment: Alignment.center,
                  child: Icon(
                    notificationManagerIconFor(
                      _iconKeyFor(payload, NotificationManagerStyles.promo),
                    ),
                    size: 52,
                    color: theme.onAccentColor,
                  ),
                ),
              if (message.dismissible)
                Positioned(
                  top: 8,
                  right: 8,
                  child: _closeButton(
                    theme,
                    actions.dismiss,
                    background: const Color(0x73000000),
                    iconColor: const Color(0xFFFFFFFF),
                    size: 34,
                  ),
                ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 12, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        payload.title,
                        style: theme.titleStyle().copyWith(fontSize: 18),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 6),
                      Text(
                        payload.body,
                        style: theme.bodyStyle(),
                        maxLines: 6,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                if (payload.actions.isNotEmpty)
                  _actionRow(context, config, message, actions),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _FullscreenStyle extends StatelessWidget {
  const _FullscreenStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    final String? image = payload.image;
    return Material(
      color: theme.backgroundColor,
      child: SafeArea(
        child: Column(
          children: <Widget>[
            Align(
              alignment: Alignment.centerRight,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(8, 6, 8, 0),
                child: message.dismissible
                    ? _closeButton(theme, actions.dismiss, size: 42)
                    : const SizedBox(height: 42),
              ),
            ),
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: theme.maxWidth),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        if (image != null)
                          ClipRRect(
                            borderRadius: BorderRadius.circular(
                              theme.borderRadius + 4,
                            ),
                            child: _image(context, config, image, height: 220),
                          )
                        else
                          Center(
                            child: _iconBubble(
                              context,
                              config,
                              _iconKeyFor(
                                payload,
                                NotificationManagerStyles.promo,
                              ),
                              104,
                            ),
                          ),
                        const SizedBox(height: 24),
                        Text(
                          payload.title,
                          style: theme.titleStyle().copyWith(
                            fontSize: 24,
                            height: 1.2,
                          ),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          payload.body,
                          style: theme.bodyStyle().copyWith(
                            fontSize: 16,
                            color: theme.textColor.withValues(alpha: 0.78),
                          ),
                          textAlign: TextAlign.center,
                        ),
                        if (payload.actions.isNotEmpty) ...<Widget>[
                          const SizedBox(height: 28),
                          for (final NotifyAction action in payload.actions)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: _filledActionButton(
                                context,
                                config,
                                actions,
                                action,
                                height: 48,
                              ),
                            ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChatStyle extends StatelessWidget {
  const _ChatStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation * 0.7,
      shadowColor: const Color(0x40000000),
      borderRadius: BorderRadius.circular(theme.borderRadius + 6),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: actions.tap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _iconBubble(
                context,
                config,
                _iconKeyFor(payload, NotificationManagerStyles.chat),
                36,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      payload.title,
                      style: theme.titleStyle().copyWith(fontSize: 14),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      payload.body,
                      style: theme.bodyStyle(),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                    if (payload.actions.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: <Widget>[
                            for (final NotifyAction action in payload.actions)
                              _filledActionButton(
                                context,
                                config,
                                actions,
                                action,
                              ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              if (message.dismissible) ...<Widget>[
                const SizedBox(width: 4),
                _closeButton(theme, actions.dismiss, size: 28),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _OrderStyle extends StatelessWidget {
  const _OrderStyle({
    required this.context,
    required this.message,
    required this.config,
    required this.actions,
  });

  final BuildContext context;
  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppConfig config;
  final NotificationManagerInAppActions actions;

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotifyPayload payload = message.payload;
    return Material(
      color: theme.backgroundColor,
      elevation: theme.elevation,
      shadowColor: const Color(0x40000000),
      borderRadius: BorderRadius.circular(theme.borderRadius),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: _iconBubble(
                    context,
                    config,
                    _iconKeyFor(payload, 'order'),
                    42,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        payload.title,
                        style: theme.titleStyle(),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        payload.body,
                        style: theme.bodyStyle(),
                        maxLines: 5,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                if (message.dismissible) _closeButton(theme, actions.dismiss),
              ],
            ),
            if (payload.actions.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: _actionRow(context, config, message, actions),
              ),
          ],
        ),
      ),
    );
  }
}
