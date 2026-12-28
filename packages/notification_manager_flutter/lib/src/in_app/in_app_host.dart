import 'package:flutter/material.dart'; // ignore: deprecated_member_use
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../config.dart';
import 'in_app_controller.dart';
import 'in_app_message.dart';
import 'in_app_theme.dart';
import 'in_app_widgets.dart';

/// Mounts the custom in-app notification UI above the application.
///
/// Add it to `MaterialApp.builder` (or `WidgetsApp.builder`) so it sits above
/// every route, dialog and bottom sheet:
///
/// ```dart
/// MaterialApp(
///   builder: (context, child) => NotificationManagerInAppHost(
///     controller: NotificationManager.instance.inApp,
///     child: child ?? const SizedBox.shrink(),
///   ),
///   ...
/// )
/// ```
///
/// * Messages are shown only while the host is mounted and the app is resumed.
/// * Non-modal styles (minimal, material, card, chat, order) float at the top
///   or bottom and leave the rest of the app interactive.
/// * Modal styles (promo, image, fullscreen) dim and block the app behind a
///   barrier that dismisses when the notification is dismissible.
/// * The host reports app lifecycle changes to the controller, which pauses
///   auto-dismiss timers while the app is in the background.
class NotificationManagerInAppHost extends StatefulWidget {
  const NotificationManagerInAppHost({
    super.key,
    required this.controller,
    required this.child,
  });

  final NotificationManagerInAppController controller;
  final Widget child;

  @override
  State<NotificationManagerInAppHost> createState() =>
      _NotificationManagerInAppHostState();
}

class _NotificationManagerInAppHostState
    extends State<NotificationManagerInAppHost>
    with WidgetsBindingObserver {
  String _direction = NotificationManagerInAppPosition.top;

  static bool _isResumed(AppLifecycleState? state) =>
      state == null || state == AppLifecycleState.resumed;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.controller.setAppResumed(
      _isResumed(WidgetsBinding.instance.lifecycleState),
    );
    widget.controller.attachHost();
  }

  @override
  void didUpdateWidget(NotificationManagerInAppHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.detachHost();
      widget.controller.setAppResumed(
        _isResumed(WidgetsBinding.instance.lifecycleState),
      );
      widget.controller.attachHost();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    widget.controller.setAppResumed(state == AppLifecycleState.resumed);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.controller.detachHost();
    super.dispose();
  }

  Widget _transition(
    Widget child,
    Animation<double> animation,
    NotificationManagerInAppAnimationConfig config,
  ) {
    switch (config.type) {
      case NotificationManagerInAppAnimationType.none:
        return child;
      case NotificationManagerInAppAnimationType.fade:
        return FadeTransition(
          opacity: CurvedAnimation(parent: animation, curve: config.curve),
          child: child,
        );
      case NotificationManagerInAppAnimationType.scale:
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(
              begin: 0.94,
              end: 1.0,
            ).animate(CurvedAnimation(parent: animation, curve: config.curve)),
            child: child,
          ),
        );
      case NotificationManagerInAppAnimationType.slide:
        final Offset begin;
        switch (_direction) {
          case NotificationManagerInAppPosition.bottom:
            begin = const Offset(0, 0.18);
          case 'modal':
            begin = const Offset(0, 0.06);
          case NotificationManagerInAppPosition.top:
          default:
            begin = const Offset(0, -0.18);
        }
        return FadeTransition(
          opacity: CurvedAnimation(parent: animation, curve: config.curve),
          child: SlideTransition(
            position: Tween<Offset>(
              begin: begin,
              end: Offset.zero,
            ).animate(CurvedAnimation(parent: animation, curve: config.curve)),
            child: child,
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppController controller = widget.controller;
    return Stack(
      children: <Widget>[
        widget.child,
        Positioned.fill(
          child: AnimatedBuilder(
            animation: controller,
            builder: (BuildContext context, Widget? _) {
              final NotificationManagerInAppMessage? message =
                  controller.current;
              if (message != null) {
                _direction = message.isModal ? 'modal' : message.position;
              }
              final NotificationManagerInAppAnimationConfig animation =
                  controller.config.animation;
              return IgnorePointer(
                ignoring: message == null,
                child: AnimatedSwitcher(
                  duration: animation.duration,
                  reverseDuration: animation.duration,
                  switchInCurve: animation.curve,
                  switchOutCurve: animation.curve,
                  layoutBuilder:
                      (Widget? currentChild, List<Widget> previousChildren) =>
                          Stack(
                            fit: StackFit.expand,
                            children: <Widget>[
                              ...previousChildren,
                              ?currentChild,
                            ],
                          ),
                  transitionBuilder: (Widget child, Animation<double> anim) =>
                      _transition(child, anim, animation),
                  child: message == null
                      ? const SizedBox.shrink(
                          key: ValueKey<String>(
                            'notification_manager_inapp_empty',
                          ),
                        )
                      : _InAppMessageLayer(
                          key: ValueKey<int>(message.entryId),
                          message: message,
                          controller: controller,
                          config: controller.config,
                        ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class _InAppMessageLayer extends StatelessWidget {
  const _InAppMessageLayer({
    super.key,
    required this.message,
    required this.controller,
    required this.config,
  });

  final NotificationManagerInAppMessage message;
  final NotificationManagerInAppController controller;
  final NotificationManagerInAppConfig config;

  Widget _withDismissDrag(
    NotificationManagerInAppActions actions,
    Widget child,
  ) {
    if (!message.dismissible || message.isModal) return child;
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onVerticalDragEnd: (DragEndDetails details) {
        final double velocity = details.primaryVelocity ?? 0;
        final bool dismiss =
            message.position == NotificationManagerInAppPosition.top
            ? velocity < -150
            : velocity > 150;
        if (dismiss) actions.dismiss();
      },
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final NotificationManagerInAppTheme theme = config.theme;
    final NotificationManagerInAppActions actions =
        NotificationManagerInAppActions(
          tap: () => controller.tap(message.entryId),
          selectAction: (String actionId) =>
              controller.selectAction(actionId, entryId: message.entryId),
          dismiss: () => controller.dismiss(
            NotificationManagerInAppDismissReason.user,
            message.entryId,
          ),
        );

    final NotificationManagerInAppCustomBuilder? customBuilder = config.builder;
    final bool isFullscreen =
        customBuilder == null &&
        message.style == NotificationManagerStyles.fullscreen;

    final Widget content = customBuilder != null
        ? Material(
            type: MaterialType.transparency,
            child: customBuilder(context, message.payload, actions),
          )
        : buildNotificationManagerInAppContent(
            context: context,
            message: message,
            config: config,
            actions: actions,
          );

    if (isFullscreen) {
      return Stack(
        fit: StackFit.expand,
        children: <Widget>[
          Positioned.fill(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: message.dismissible ? actions.dismiss : null,
              child: ColoredBox(color: theme.barrierColor),
            ),
          ),
          content,
        ],
      );
    }

    if (message.isModal) {
      return Stack(
        fit: StackFit.expand,
        children: <Widget>[
          Positioned.fill(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: message.dismissible ? actions.dismiss : null,
              child: ColoredBox(color: theme.barrierColor),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: EdgeInsets.all(theme.margin.left + 12),
              child: Center(
                child: SingleChildScrollView(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: theme.maxWidth),
                    child: content,
                  ),
                ),
              ),
            ),
          ),
        ],
      );
    }

    final Alignment alignment =
        message.position == NotificationManagerInAppPosition.bottom
        ? Alignment.bottomCenter
        : Alignment.topCenter;
    return SafeArea(
      child: Align(
        alignment: alignment,
        child: Padding(
          padding: theme.margin,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: theme.maxWidth),
            child: _withDismissDrag(actions, content),
          ),
        ),
      ),
    );
  }
}
