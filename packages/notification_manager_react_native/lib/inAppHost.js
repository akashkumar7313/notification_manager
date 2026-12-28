"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerInAppHost = NotificationManagerInAppHost;
exports.setNotificationManagerSharedResolver = setNotificationManagerSharedResolver;
exports.useNotificationManagerInApp = useNotificationManagerInApp;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = require("react");
const react_native_1 = require("react-native");
const ICON_GLYPHS = {
    order: '🛍',
    chat: '💬',
    promo: '🏷',
    system: '🔔',
    info: 'ℹ',
    warning: '⚠',
    success: '✓',
    error: '✕',
    bell: '🔔',
};
function iconColorFor(iconKey, theme) {
    switch (iconKey) {
        case 'success':
            return theme.successColor ?? '#16A34A';
        case 'warning':
            return theme.warningColor ?? '#D97706';
        case 'error':
            return theme.destructiveColor ?? '#DC2626';
        default:
            return theme.accentColor ?? '#2563EB';
    }
}
function isResumedState(state) {
    // Treat unknown/missing states (early startup, test mocks) as resumed.
    // Only an explicit background/inactive state pauses in-app timers.
    return typeof state !== 'string' || state === 'active';
}
function fontWeightTitle() {
    return { fontWeight: '700' };
}
/**
 * Host component for NotificationManager custom in-app notifications. Mount it once near
 * the root of the app, wrapping your navigator:
 *
 * ```tsx
 * <NotificationManagerInAppHost notificationManager={notificationManager}>
 *   <NavigationContainer>...</NavigationContainer>
 * </NotificationManagerInAppHost>
 * ```
 *
 * It renders the active message above the app, reports app foreground state
 * to the controller (pausing auto-dismiss timers while backgrounded), and
 * handles taps, actions and dismissal.
 */
function NotificationManagerInAppHost(props) {
    const controller = props.controller ?? props.notificationManager?.inApp ?? NotificationManagerShared()?.inApp;
    if (!controller) {
        throw new Error('NotificationManagerInAppHost requires a configured NotificationManager instance or an in-app controller.');
    }
    return (0, jsx_runtime_1.jsx)(NotificationManagerInAppHostInner, { ...props, controller: controller });
}
let sharedResolver = null;
/** @internal configured by index.ts to avoid a circular import. */
function setNotificationManagerSharedResolver(resolver) {
    sharedResolver = resolver;
}
function NotificationManagerShared() {
    return sharedResolver ? sharedResolver() : null;
}
function NotificationManagerInAppHostInner({ controller, children, renderMessage, renderImage, renderIcon, style, }) {
    const snapshot = (0, react_1.useSyncExternalStore)(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const message = snapshot.current;
    const theme = controller.resolvedConfig.theme;
    (0, react_1.useEffect)(() => {
        let active = true;
        try {
            const current = react_native_1.AppState.currentState;
            controller.setAppResumed(isResumedState(current));
        }
        catch {
            // AppState may be unavailable in some test environments.
        }
        controller.attachHost();
        let subscription = null;
        try {
            subscription = react_native_1.AppState.addEventListener('change', (next) => {
                if (active)
                    controller.setAppResumed(next === 'active');
            });
        }
        catch {
            subscription = null;
        }
        return () => {
            active = false;
            try {
                subscription?.remove();
            }
            catch {
                // Ignore.
            }
            controller.detachHost();
        };
    }, [controller]);
    const helpers = (0, react_1.useMemo)(() => {
        if (!message)
            return null;
        return {
            message,
            theme,
            actions: {
                tap: () => controller.tap(message.entryId),
                selectAction: (actionId) => controller.selectAction(actionId, message.entryId),
                dismiss: () => controller.dismiss(message.entryId, 'user'),
            },
        };
    }, [controller, message, theme]);
    return ((0, jsx_runtime_1.jsxs)(react_native_1.View, { style: [styles.root, style], children: [children, message && helpers ? ((0, jsx_runtime_1.jsx)(InAppLayer, { message: message, theme: theme, helpers: helpers, animationType: controller.resolvedConfig.animation.type, animationDurationMs: controller.resolvedConfig.animation.durationMs, renderMessage: renderMessage, renderImage: renderImage, renderIcon: renderIcon, onDismiss: () => controller.dismiss(message.entryId, 'user') }, message.entryId)) : null] }));
}
function InAppLayer({ message, theme, helpers, animationType, animationDurationMs, renderMessage, renderImage, renderIcon, onDismiss, }) {
    const progress = (0, react_1.useRef)(new react_native_1.Animated.Value(animationType === 'none' ? 1 : 0)).current;
    (0, react_1.useEffect)(() => {
        if (animationType === 'none') {
            progress.setValue(1);
            return;
        }
        const animation = react_native_1.Animated.timing(progress, {
            toValue: 1,
            duration: Math.max(0, animationDurationMs),
            useNativeDriver: true,
        });
        animation.start();
        return () => animation.stop();
    }, [animationDurationMs, animationType, progress]);
    const animatedStyle = animationType === 'fade'
        ? { opacity: progress }
        : animationType === 'scale'
            ? {
                opacity: progress,
                transform: [
                    {
                        scale: progress.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.94, 1],
                        }),
                    },
                ],
            }
            : animationType === 'slide'
                ? {
                    opacity: progress,
                    transform: [
                        {
                            translateY: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: [message.position === 'bottom' ? 24 : message.isModal ? 12 : -24, 0],
                            }),
                        },
                    ],
                }
                : {};
    const content = renderMessage ? (renderMessage(helpers)) : ((0, jsx_runtime_1.jsx)(BuiltInContent, { message: message, theme: theme, helpers: helpers, renderImage: renderImage, renderIcon: renderIcon }));
    const margin = theme.margin ?? 12;
    const maxWidth = theme.maxWidth ?? 520;
    if (message.isModal) {
        return ((0, jsx_runtime_1.jsxs)(react_native_1.View, { style: styles.layer, pointerEvents: "box-none", children: [(0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityLabel: "Close notification", style: [
                        react_native_1.StyleSheet.absoluteFill,
                        { backgroundColor: theme.barrierColor ?? 'rgba(0,0,0,0.45)' },
                    ], onPress: () => {
                        if (message.dismissible)
                            onDismiss();
                    } }), (0, jsx_runtime_1.jsx)(react_native_1.Animated.View, { pointerEvents: "box-none", style: [
                        styles.modalContainer,
                        { padding: margin, maxWidth: maxWidth + margin * 2 },
                        animatedStyle,
                    ], children: (0, jsx_runtime_1.jsx)(react_native_1.View, { style: [
                            message.style === 'fullscreen' ? styles.fullscreenCard : styles.modalCard,
                            message.style === 'fullscreen'
                                ? null
                                : {
                                    backgroundColor: theme.backgroundColor ?? '#FFFFFF',
                                    borderRadius: theme.borderRadius ?? 16,
                                },
                        ], children: content }) })] }));
    }
    return ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: styles.layer, pointerEvents: "box-none", children: (0, jsx_runtime_1.jsx)(react_native_1.Animated.View, { pointerEvents: "box-none", style: [
                message.position === 'top' ? styles.positionTop : styles.positionBottom,
                { padding: margin, maxWidth: maxWidth + margin * 2 },
                animatedStyle,
            ], children: content }) }));
}
// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------
function CloseButton({ theme, onDismiss, background, iconColor, size = 30, }) {
    return ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: "Dismiss notification", onPress: onDismiss, hitSlop: 10, style: {
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: background ?? 'transparent',
        }, children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: {
                fontSize: theme.closeIconSize ?? 22,
                lineHeight: (theme.closeIconSize ?? 22) + 2,
                color: iconColor ?? theme.closeButtonColor ?? '#6B7280',
            }, children: "\u00D7" }) }));
}
function IconBubble({ iconKey, size, theme, useAccent = false, renderIcon, message, }) {
    const key = iconKey ?? 'system';
    const fg = useAccent
        ? theme.onAccentColor ?? '#FFFFFF'
        : iconColorFor(iconKey, theme);
    const bg = useAccent ? theme.accentColor ?? '#2563EB' : `${fg}24`;
    return ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: {
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: bg,
        }, children: renderIcon ? (renderIcon(key, size * 0.55, fg, message)) : ((0, jsx_runtime_1.jsx)(react_native_1.Text, { style: { fontSize: size * 0.5, color: fg, lineHeight: size * 0.68 }, children: ICON_GLYPHS[key] ?? ICON_GLYPHS.bell })) }));
}
function InAppImage({ url, height, theme, renderImage, message, }) {
    if (renderImage) {
        return (0, jsx_runtime_1.jsx)(react_native_1.View, { style: { height }, children: renderImage(url, height, message) });
    }
    return ((0, jsx_runtime_1.jsx)(react_native_1.Image, { source: { uri: url }, accessibilityLabel: message.payload.title, style: {
            height,
            width: '100%',
            backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
        }, resizeMode: "cover" }));
}
function FilledActionButton({ action, onPress, theme, }) {
    const bg = action.destructive
        ? theme.destructiveColor ?? '#DC2626'
        : theme.accentColor ?? '#2563EB';
    return ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: action.title, onPress: onPress, style: ({ pressed }) => ({
            paddingHorizontal: 16,
            paddingVertical: 9,
            borderRadius: 10,
            backgroundColor: bg,
            opacity: pressed ? 0.8 : 1,
        }), children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: {
                color: theme.onAccentColor ?? '#FFFFFF',
                fontSize: theme.actionFontSize ?? 14,
                fontWeight: '600',
            }, children: action.title }) }));
}
function TextActionButton({ action, onPress, theme, }) {
    const color = action.destructive
        ? theme.destructiveColor ?? '#DC2626'
        : theme.accentColor ?? '#2563EB';
    return ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: action.title, onPress: onPress, style: ({ pressed }) => ({
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 8,
            opacity: pressed ? 0.7 : 1,
        }), children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: {
                color,
                fontSize: theme.actionFontSize ?? 14,
                fontWeight: '600',
            }, children: action.title }) }));
}
function ActionRow({ actions, helpers, theme, }) {
    if (actions.length === 0)
        return null;
    return ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            marginTop: 10,
            gap: theme.actionSpacing ?? 8,
        }, children: actions.map((action) => ((0, jsx_runtime_1.jsx)(FilledActionButton, { action: action, theme: theme, onPress: () => helpers.actions.selectAction(action.id) }, action.id))) }));
}
function titleStyle(theme) {
    return {
        fontSize: theme.titleFontSize ?? 16,
        color: theme.textColor ?? '#111827',
        fontFamily: theme.fontFamily,
        ...fontWeightTitle(),
    };
}
function bodyStyle(theme) {
    return {
        fontSize: theme.bodyFontSize ?? 14,
        color: theme.secondaryTextColor ?? '#6B7280',
        fontFamily: theme.fontFamily,
        lineHeight: (theme.bodyFontSize ?? 14) * 1.4,
    };
}
// ---------------------------------------------------------------------------
// Built-in styles
// ---------------------------------------------------------------------------
function BuiltInContent({ message, theme, helpers, renderImage, renderIcon, }) {
    const common = { message, theme, helpers, renderImage, renderIcon };
    switch (message.style) {
        case 'minimal':
            return (0, jsx_runtime_1.jsx)(MinimalStyle, { ...common });
        case 'material':
            return (0, jsx_runtime_1.jsx)(MaterialStyle, { ...common });
        case 'promo':
            return (0, jsx_runtime_1.jsx)(PromoStyle, { ...common });
        case 'image':
            return (0, jsx_runtime_1.jsx)(ImageStyleCard, { ...common });
        case 'fullscreen':
            return (0, jsx_runtime_1.jsx)(FullscreenStyle, { ...common });
        case 'chat':
            return (0, jsx_runtime_1.jsx)(ChatStyle, { ...common });
        case 'order':
            return (0, jsx_runtime_1.jsx)(OrderStyle, { ...common });
        case 'card':
        default:
            return (0, jsx_runtime_1.jsx)(CardStyle, { ...common });
    }
}
function MinimalStyle({ message, theme, helpers, renderIcon }) {
    const payload = message.payload;
    return ((0, jsx_runtime_1.jsxs)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            paddingVertical: 10,
            paddingHorizontal: 12,
            gap: 10,
            shadowColor: '#000',
            shadowOpacity: 0.12,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
            elevation: theme.elevation ?? 6,
            borderWidth: 1,
            borderColor: theme.borderColor ?? '#E5E7EB',
        }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'system', size: 34, theme: theme, useAccent: true, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flex: 1 }, children: [(0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: [titleStyle(theme), { fontSize: (theme.titleFontSize ?? 16) - 2 }], children: payload.title }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: bodyStyle(theme), children: payload.body })] }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss, background: theme.secondaryBackgroundColor })) : null] }));
}
function MaterialStyle({ message, theme, helpers, renderIcon }) {
    const payload = message.payload;
    return ((0, jsx_runtime_1.jsxs)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: Math.max(4, (theme.borderRadius ?? 16) / 2),
            padding: 14,
            shadowColor: '#000',
            shadowOpacity: 0.16,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 3 },
            elevation: theme.elevation ?? 6,
        }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'center', gap: 10 }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.Pressable, { onPress: helpers.actions.tap, accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, style: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'system', size: 38, theme: theme, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 2, style: [titleStyle(theme), { flex: 1 }], children: payload.title })] }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { marginTop: 8 }], children: payload.body }), payload.actions.length > 0 ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: {
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'flex-end',
                    marginTop: 8,
                    borderTopWidth: react_native_1.StyleSheet.hairlineWidth,
                    borderTopColor: theme.borderColor ?? '#E5E7EB',
                    paddingTop: 4,
                    gap: theme.actionSpacing ?? 8,
                }, children: payload.actions.map((action) => ((0, jsx_runtime_1.jsx)(TextActionButton, { action: action, theme: theme, onPress: () => helpers.actions.selectAction(action.id) }, action.id))) })) : null] }));
}
function CardStyle({ message, theme, helpers, renderImage, renderIcon }) {
    const payload = message.payload;
    return ((0, jsx_runtime_1.jsxs)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            overflow: 'hidden',
            shadowColor: '#000',
            shadowOpacity: 0.16,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: theme.elevation ?? 6,
        }, children: [payload.image ? ((0, jsx_runtime_1.jsx)(InAppImage, { url: payload.image, height: theme.imageHeight ?? 180, theme: theme, renderImage: renderImage, message: message })) : null, (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { padding: 14 }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'system', size: 38, theme: theme, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flex: 1 }, children: [(0, jsx_runtime_1.jsx)(react_native_1.Text, { style: titleStyle(theme), children: payload.title }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { marginTop: 4 }], children: payload.body })] }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(ActionRow, { actions: payload.actions, helpers: helpers, theme: theme })] })] }));
}
function PromoStyle({ message, theme, helpers, renderImage, renderIcon }) {
    const payload = message.payload;
    const accent = theme.accentColor ?? '#2563EB';
    return ((0, jsx_runtime_1.jsxs)(react_native_1.View, { style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            overflow: 'hidden',
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 10 },
            elevation: (theme.elevation ?? 6) + 2,
        }, children: [payload.image ? ((0, jsx_runtime_1.jsxs)(react_native_1.View, { children: [(0, jsx_runtime_1.jsx)(InAppImage, { url: payload.image, height: Math.round((theme.imageHeight ?? 180) * 1.15), theme: theme, renderImage: renderImage, message: message }), message.dismissible ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: styles.promoClose, children: (0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss, background: "rgba(0,0,0,0.35)", iconColor: "#FFFFFF" }) })) : null] })) : null, (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { padding: 18 }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'center', gap: 8 }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'promo', size: 32, theme: theme, useAccent: true, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [titleStyle(theme), { flex: 1, fontSize: (theme.titleFontSize ?? 16) + 2 }], children: payload.title }), !payload.image && message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { marginTop: 10 }], children: payload.body }), payload.actions.length > 0 ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { marginTop: 16, gap: theme.actionSpacing ?? 8 }, children: payload.actions.map((action) => ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: action.title, onPress: () => helpers.actions.selectAction(action.id), style: ({ pressed }) => ({
                                height: 46,
                                borderRadius: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: action.destructive
                                    ? theme.destructiveColor ?? '#DC2626'
                                    : accent,
                                opacity: pressed ? 0.85 : 1,
                            }), children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: {
                                    color: theme.onAccentColor ?? '#FFFFFF',
                                    fontSize: (theme.actionFontSize ?? 14) + 1,
                                    fontWeight: '700',
                                }, children: action.title }) }, action.id))) })) : null] })] }));
}
function ImageStyleCard({ message, theme, helpers, renderImage, renderIcon }) {
    const payload = message.payload;
    const imageHeight = Math.round((theme.imageHeight ?? 180) * 1.3);
    return ((0, jsx_runtime_1.jsxs)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            overflow: 'hidden',
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 10 },
            elevation: (theme.elevation ?? 6) + 2,
        }, children: [payload.image ? ((0, jsx_runtime_1.jsx)(InAppImage, { url: payload.image, height: imageHeight, theme: theme, renderImage: renderImage, message: message })) : ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: {
                    height: imageHeight,
                    backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
                    alignItems: 'center',
                    justifyContent: 'center',
                }, children: (0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'system', size: 56, theme: theme, useAccent: true, renderIcon: renderIcon, message: message }) })), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { padding: 16 }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, children: [(0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [titleStyle(theme), { flex: 1 }], children: payload.title }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { marginTop: 6 }], children: payload.body }), (0, jsx_runtime_1.jsx)(ActionRow, { actions: payload.actions, helpers: helpers, theme: theme })] })] }));
}
function FullscreenStyle({ message, theme, helpers, renderImage, renderIcon }) {
    const payload = message.payload;
    const accent = theme.accentColor ?? '#2563EB';
    return ((0, jsx_runtime_1.jsxs)(react_native_1.View, { style: [
            styles.fullscreenInner,
            { backgroundColor: theme.backgroundColor ?? '#FFFFFF', borderRadius: theme.borderRadius ?? 16 },
        ], children: [message.dismissible ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { flexDirection: 'row', justifyContent: 'flex-end' }, children: (0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss, background: theme.secondaryBackgroundColor }) })) : null, (0, jsx_runtime_1.jsxs)(react_native_1.ScrollView, { contentContainerStyle: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingBottom: 12 }, showsVerticalScrollIndicator: false, children: [payload.image ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { borderRadius: theme.borderRadius ?? 16, overflow: 'hidden', marginBottom: 20 }, children: (0, jsx_runtime_1.jsx)(InAppImage, { url: payload.image, height: Math.round((theme.imageHeight ?? 180) * 1.2), theme: theme, renderImage: renderImage, message: message }) })) : ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { alignItems: 'center', marginBottom: 18 }, children: (0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'system', size: 64, theme: theme, useAccent: true, renderIcon: renderIcon, message: message }) })), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [
                            titleStyle(theme),
                            { fontSize: (theme.titleFontSize ?? 16) + 8, lineHeight: ((theme.titleFontSize ?? 16) + 8) * 1.2, textAlign: 'center' },
                        ], children: payload.title }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [
                            bodyStyle(theme),
                            { fontSize: (theme.bodyFontSize ?? 14) + 2, textAlign: 'center', marginTop: 12 },
                        ], children: payload.body }), payload.actions.length > 0 ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { marginTop: 26, gap: 10 }, children: payload.actions.map((action) => ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: action.title, onPress: () => helpers.actions.selectAction(action.id), style: ({ pressed }) => ({
                                height: 48,
                                borderRadius: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: action.destructive
                                    ? theme.destructiveColor ?? '#DC2626'
                                    : accent,
                                opacity: pressed ? 0.85 : 1,
                            }), children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: {
                                    color: theme.onAccentColor ?? '#FFFFFF',
                                    fontSize: (theme.actionFontSize ?? 14) + 1,
                                    fontWeight: '600',
                                }, children: action.title }) }, action.id))) })) : null] })] }));
}
function ChatStyle({ message, theme, helpers, renderIcon }) {
    const payload = message.payload;
    return ((0, jsx_runtime_1.jsxs)(react_native_1.View, { style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            padding: 14,
            shadowColor: '#000',
            shadowOpacity: 0.16,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: theme.elevation ?? 6,
        }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'center', gap: 10 }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'chat', size: 38, theme: theme, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flex: 1 }, children: [(0, jsx_runtime_1.jsx)(react_native_1.Text, { numberOfLines: 1, style: titleStyle(theme), children: payload.title }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { fontSize: (theme.bodyFontSize ?? 14) - 2 }], children: "New message" })] }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
                    marginTop: 12,
                    backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
                    borderRadius: Math.max(8, (theme.borderRadius ?? 16) - 4),
                    borderBottomLeftRadius: 4,
                    padding: 12,
                }, children: (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { color: theme.textColor ?? '#111827' }], children: payload.body }) }), (0, jsx_runtime_1.jsx)(ActionRow, { actions: payload.actions, helpers: helpers, theme: theme })] }));
}
function OrderStyle({ message, theme, helpers, renderImage, renderIcon }) {
    const payload = message.payload;
    const orderId = payload.data.order_id ?? payload.data.orderId;
    return ((0, jsx_runtime_1.jsx)(react_native_1.Pressable, { accessibilityRole: "button", accessibilityLabel: `${payload.title}. ${payload.body}`, onPress: helpers.actions.tap, style: {
            backgroundColor: theme.backgroundColor ?? '#FFFFFF',
            borderRadius: theme.borderRadius ?? 16,
            overflow: 'hidden',
            shadowColor: '#000',
            shadowOpacity: 0.16,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: theme.elevation ?? 6,
        }, children: (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row' }, children: [(0, jsx_runtime_1.jsx)(react_native_1.View, { style: { width: 4, backgroundColor: theme.accentColor ?? '#2563EB' } }), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flex: 1, padding: 14 }, children: [(0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flexDirection: 'row', alignItems: 'center', gap: 10 }, children: [(0, jsx_runtime_1.jsx)(IconBubble, { iconKey: payload.icon ?? 'order', size: 38, theme: theme, renderIcon: renderIcon, message: message }), (0, jsx_runtime_1.jsxs)(react_native_1.View, { style: { flex: 1 }, children: [(0, jsx_runtime_1.jsx)(react_native_1.Text, { style: titleStyle(theme), children: payload.title }), orderId ? ((0, jsx_runtime_1.jsxs)(react_native_1.Text, { style: [
                                                bodyStyle(theme),
                                                { fontSize: (theme.bodyFontSize ?? 14) - 2, color: theme.accentColor ?? '#2563EB', fontWeight: '600' },
                                            ], children: ["Order #", orderId] })) : null] }), message.dismissible ? ((0, jsx_runtime_1.jsx)(CloseButton, { theme: theme, onDismiss: helpers.actions.dismiss })) : null] }), (0, jsx_runtime_1.jsx)(react_native_1.Text, { style: [bodyStyle(theme), { marginTop: 8 }], children: payload.body }), payload.image ? ((0, jsx_runtime_1.jsx)(react_native_1.View, { style: { marginTop: 10, borderRadius: 10, overflow: 'hidden' }, children: (0, jsx_runtime_1.jsx)(InAppImage, { url: payload.image, height: Math.round((theme.imageHeight ?? 180) * 0.8), theme: theme, renderImage: renderImage, message: message }) })) : null, (0, jsx_runtime_1.jsx)(ActionRow, { actions: payload.actions, helpers: helpers, theme: theme })] })] }) }));
}
const styles = react_native_1.StyleSheet.create({
    root: { flex: 1 },
    layer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1000,
        elevation: 1000,
    },
    positionTop: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        alignSelf: 'center',
        width: '100%',
    },
    positionBottom: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        alignSelf: 'center',
        width: '100%',
    },
    modalContainer: {
        flex: 1,
        width: '100%',
        alignSelf: 'center',
        justifyContent: 'center',
    },
    modalCard: {
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
    },
    fullscreenCard: {
        flex: 1,
    },
    fullscreenInner: {
        flex: 1,
        paddingTop: 12,
    },
    promoClose: {
        position: 'absolute',
        top: 8,
        right: 8,
    },
});
// Keep a reference so bundlers do not tree-shake the helper hook.
function useNotificationManagerInApp(controller) {
    const snapshot = (0, react_1.useSyncExternalStore)(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const [current, setCurrent] = (0, react_1.useState)(snapshot.current);
    (0, react_1.useEffect)(() => {
        setCurrent(snapshot.current);
    }, [snapshot]);
    return current;
}
