import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Animated,
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { NotifyAction } from 'notification-manager-protocol';

import type { NotificationManagerInAppController } from './inAppController';
import type { NotificationManager, NotificationManagerInAppMessage } from './index';
import type { NotificationManagerInAppTheme } from './types';

/** Props passed to custom in-app renderers. */
export interface NotificationManagerInAppRenderHelpers {
  message: NotificationManagerInAppMessage;
  theme: NotificationManagerInAppTheme;
  actions: {
    tap: () => void;
    selectAction: (actionId: string) => void;
    dismiss: () => void;
  };
}

export interface NotificationManagerInAppHostProps {
  /** SDK instance or bare in-app controller. Defaults to `NotificationManager.shared`. */
  controller?: NotificationManagerInAppController;
  notificationManager?: NotificationManager;
  children?: React.ReactNode;
  /** Replaces the built-in rendering for every style. */
  renderMessage?: (helpers: NotificationManagerInAppRenderHelpers) => React.ReactNode;
  /** Replaces the default `<Image>` used for notification images. */
  renderImage?: (url: string, height: number, message: NotificationManagerInAppMessage) => React.ReactNode;
  /** Replaces the default icon glyph/text rendering. */
  renderIcon?: (
    iconKey: string,
    size: number,
    color: string,
    message: NotificationManagerInAppMessage,
  ) => React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const ICON_GLYPHS: Record<string, string> = {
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

function iconColorFor(iconKey: string | undefined, theme: NotificationManagerInAppTheme): string {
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

function isResumedState(state: unknown): boolean {
  // Treat unknown/missing states (early startup, test mocks) as resumed.
  // Only an explicit background/inactive state pauses in-app timers.
  return typeof state !== 'string' || state === 'active';
}

function fontWeightTitle(): TextStyle {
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
export function NotificationManagerInAppHost(props: NotificationManagerInAppHostProps): React.ReactElement {
  const controller = props.controller ?? props.notificationManager?.inApp ?? (NotificationManagerShared()?.inApp as NotificationManagerInAppController);
  if (!controller) {
    throw new Error(
      'NotificationManagerInAppHost requires a configured NotificationManager instance or an in-app controller.',
    );
  }
  return <NotificationManagerInAppHostInner {...props} controller={controller} />;
}

let sharedResolver: (() => NotificationManager | null) | null = null;

/** @internal configured by index.ts to avoid a circular import. */
export function setNotificationManagerSharedResolver(resolver: () => NotificationManager | null): void {
  sharedResolver = resolver;
}

function NotificationManagerShared(): NotificationManager | null {
  return sharedResolver ? sharedResolver() : null;
}

function NotificationManagerInAppHostInner({
  controller,
  children,
  renderMessage,
  renderImage,
  renderIcon,
  style,
}: NotificationManagerInAppHostProps & { controller: NotificationManagerInAppController }): React.ReactElement {
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const message = snapshot.current;
  const theme = controller.resolvedConfig.theme;

  useEffect(() => {
    let active = true;
    try {
      const current = AppState.currentState;
      controller.setAppResumed(isResumedState(current));
    } catch {
      // AppState may be unavailable in some test environments.
    }
    controller.attachHost();
    let subscription: { remove(): void } | null = null;
    try {
      subscription = AppState.addEventListener('change', (next) => {
        if (active) controller.setAppResumed(next === 'active');
      });
    } catch {
      subscription = null;
    }
    return () => {
      active = false;
      try {
        subscription?.remove();
      } catch {
        // Ignore.
      }
      controller.detachHost();
    };
  }, [controller]);

  const helpers = useMemo<NotificationManagerInAppRenderHelpers | null>(() => {
    if (!message) return null;
    return {
      message,
      theme,
      actions: {
        tap: () => controller.tap(message.entryId),
        selectAction: (actionId: string) =>
          controller.selectAction(actionId, message.entryId),
        dismiss: () => controller.dismiss(message.entryId, 'user'),
      },
    };
  }, [controller, message, theme]);

  return (
    <View style={[styles.root, style]}>
      {children}
      {message && helpers ? (
        <InAppLayer
          key={message.entryId}
          message={message}
          theme={theme}
          helpers={helpers}
          animationType={controller.resolvedConfig.animation.type}
          animationDurationMs={controller.resolvedConfig.animation.durationMs}
          renderMessage={renderMessage}
          renderImage={renderImage}
          renderIcon={renderIcon}
          onDismiss={() => controller.dismiss(message.entryId, 'user')}
        />
      ) : null}
    </View>
  );
}

function InAppLayer({
  message,
  theme,
  helpers,
  animationType,
  animationDurationMs,
  renderMessage,
  renderImage,
  renderIcon,
  onDismiss,
}: {
  message: NotificationManagerInAppMessage;
  theme: NotificationManagerInAppTheme;
  helpers: NotificationManagerInAppRenderHelpers;
  animationType: string;
  animationDurationMs: number;
  renderMessage?: NotificationManagerInAppHostProps['renderMessage'];
  renderImage?: NotificationManagerInAppHostProps['renderImage'];
  renderIcon?: NotificationManagerInAppHostProps['renderIcon'];
  onDismiss: () => void;
}): React.ReactElement {
  const progress = useRef(new Animated.Value(animationType === 'none' ? 1 : 0)).current;

  useEffect(() => {
    if (animationType === 'none') {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(0, animationDurationMs),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [animationDurationMs, animationType, progress]);

  const animatedStyle: Record<string, unknown> =
    animationType === 'fade'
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

  const content = renderMessage ? (
    renderMessage(helpers)
  ) : (
    <BuiltInContent
      message={message}
      theme={theme}
      helpers={helpers}
      renderImage={renderImage}
      renderIcon={renderIcon}
    />
  );

  const margin = theme.margin ?? 12;
  const maxWidth = theme.maxWidth ?? 520;

  if (message.isModal) {
    return (
      <View style={styles.layer} pointerEvents="box-none">
        <Pressable
          accessibilityLabel="Close notification"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.barrierColor ?? 'rgba(0,0,0,0.45)' },
          ]}
          onPress={() => {
            if (message.dismissible) onDismiss();
          }}
        />
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.modalContainer,
            { padding: margin, maxWidth: maxWidth + margin * 2 },
            animatedStyle,
          ]}
        >
          <View
            style={[
              message.style === 'fullscreen' ? styles.fullscreenCard : styles.modalCard,
              message.style === 'fullscreen'
                ? null
                : {
                    backgroundColor: theme.backgroundColor ?? '#FFFFFF',
                    borderRadius: theme.borderRadius ?? 16,
                  },
            ]}
          >
            {content}
          </View>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Animated.View
        pointerEvents="box-none"
        style={[
          message.position === 'top' ? styles.positionTop : styles.positionBottom,
          { padding: margin, maxWidth: maxWidth + margin * 2 },
          animatedStyle,
        ]}
      >
        {content}
      </Animated.View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

function CloseButton({
  theme,
  onDismiss,
  background,
  iconColor,
  size = 30,
}: {
  theme: NotificationManagerInAppTheme;
  onDismiss: () => void;
  background?: string;
  iconColor?: string;
  size?: number;
}): React.ReactElement {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Dismiss notification"
      onPress={onDismiss}
      hitSlop={10}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: background ?? 'transparent',
      }}
    >
      <Text
        style={{
          fontSize: theme.closeIconSize ?? 22,
          lineHeight: (theme.closeIconSize ?? 22) + 2,
          color: iconColor ?? theme.closeButtonColor ?? '#6B7280',
        }}
      >
        ×
      </Text>
    </Pressable>
  );
}

function IconBubble({
  iconKey,
  size,
  theme,
  useAccent = false,
  renderIcon,
  message,
}: {
  iconKey: string | undefined;
  size: number;
  theme: NotificationManagerInAppTheme;
  useAccent?: boolean;
  renderIcon?: NotificationManagerInAppHostProps['renderIcon'];
  message: NotificationManagerInAppMessage;
}): React.ReactElement {
  const key = iconKey ?? 'system';
  const fg = useAccent
    ? theme.onAccentColor ?? '#FFFFFF'
    : iconColorFor(iconKey, theme);
  const bg = useAccent ? theme.accentColor ?? '#2563EB' : `${fg}24`;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
      }}
    >
      {renderIcon ? (
        renderIcon(key, size * 0.55, fg, message)
      ) : (
        <Text style={{ fontSize: size * 0.5, color: fg, lineHeight: size * 0.68 }}>
          {ICON_GLYPHS[key] ?? ICON_GLYPHS.bell}
        </Text>
      )}
    </View>
  );
}

function InAppImage({
  url,
  height,
  theme,
  renderImage,
  message,
}: {
  url: string;
  height: number;
  theme: NotificationManagerInAppTheme;
  renderImage?: NotificationManagerInAppHostProps['renderImage'];
  message: NotificationManagerInAppMessage;
}): React.ReactElement {
  if (renderImage) {
    return <View style={{ height }}>{renderImage(url, height, message)}</View>;
  }
  return (
    <Image
      source={{ uri: url }}
      accessibilityLabel={message.payload.title}
      style={{
        height,
        width: '100%',
        backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
      }}
      resizeMode="cover"
    />
  );
}

function FilledActionButton({
  action,
  onPress,
  theme,
}: {
  action: NotifyAction;
  onPress: () => void;
  theme: NotificationManagerInAppTheme;
}): React.ReactElement {
  const bg = action.destructive
    ? theme.destructiveColor ?? '#DC2626'
    : theme.accentColor ?? '#2563EB';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.title}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 16,
        paddingVertical: 9,
        borderRadius: 10,
        backgroundColor: bg,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text
        numberOfLines={1}
        style={{
          color: theme.onAccentColor ?? '#FFFFFF',
          fontSize: theme.actionFontSize ?? 14,
          fontWeight: '600',
        }}
      >
        {action.title}
      </Text>
    </Pressable>
  );
}

function TextActionButton({
  action,
  onPress,
  theme,
}: {
  action: NotifyAction;
  onPress: () => void;
  theme: NotificationManagerInAppTheme;
}): React.ReactElement {
  const color = action.destructive
    ? theme.destructiveColor ?? '#DC2626'
    : theme.accentColor ?? '#2563EB';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.title}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        numberOfLines={1}
        style={{
          color,
          fontSize: theme.actionFontSize ?? 14,
          fontWeight: '600',
        }}
      >
        {action.title}
      </Text>
    </Pressable>
  );
}

function ActionRow({
  actions,
  helpers,
  theme,
}: {
  actions: NotifyAction[];
  helpers: NotificationManagerInAppRenderHelpers;
  theme: NotificationManagerInAppTheme;
}): React.ReactElement | null {
  if (actions.length === 0) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        marginTop: 10,
        gap: theme.actionSpacing ?? 8,
      }}
    >
      {actions.map((action) => (
        <FilledActionButton
          key={action.id}
          action={action}
          theme={theme}
          onPress={() => helpers.actions.selectAction(action.id)}
        />
      ))}
    </View>
  );
}

function titleStyle(theme: NotificationManagerInAppTheme): TextStyle {
  return {
    fontSize: theme.titleFontSize ?? 16,
    color: theme.textColor ?? '#111827',
    fontFamily: theme.fontFamily,
    ...fontWeightTitle(),
  };
}

function bodyStyle(theme: NotificationManagerInAppTheme): TextStyle {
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

function BuiltInContent({
  message,
  theme,
  helpers,
  renderImage,
  renderIcon,
}: {
  message: NotificationManagerInAppMessage;
  theme: NotificationManagerInAppTheme;
  helpers: NotificationManagerInAppRenderHelpers;
  renderImage?: NotificationManagerInAppHostProps['renderImage'];
  renderIcon?: NotificationManagerInAppHostProps['renderIcon'];
}): React.ReactElement {
  const common = { message, theme, helpers, renderImage, renderIcon };
  switch (message.style) {
    case 'minimal':
      return <MinimalStyle {...common} />;
    case 'material':
      return <MaterialStyle {...common} />;
    case 'promo':
      return <PromoStyle {...common} />;
    case 'image':
      return <ImageStyleCard {...common} />;
    case 'fullscreen':
      return <FullscreenStyle {...common} />;
    case 'chat':
      return <ChatStyle {...common} />;
    case 'order':
      return <OrderStyle {...common} />;
    case 'card':
    default:
      return <CardStyle {...common} />;
  }
}

interface StyleProps {
  message: NotificationManagerInAppMessage;
  theme: NotificationManagerInAppTheme;
  helpers: NotificationManagerInAppRenderHelpers;
  renderImage?: NotificationManagerInAppHostProps['renderImage'];
  renderIcon?: NotificationManagerInAppHostProps['renderIcon'];
}

function MinimalStyle({ message, theme, helpers, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payload.title}. ${payload.body}`}
      onPress={helpers.actions.tap}
      style={{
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
      }}
    >
      <IconBubble
        iconKey={payload.icon ?? 'system'}
        size={34}
        theme={theme}
        useAccent
        renderIcon={renderIcon}
        message={message}
      />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={[titleStyle(theme), { fontSize: (theme.titleFontSize ?? 16) - 2 }]}>
          {payload.title}
        </Text>
        <Text numberOfLines={1} style={bodyStyle(theme)}>
          {payload.body}
        </Text>
      </View>
      {message.dismissible ? (
        <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} background={theme.secondaryBackgroundColor} />
      ) : null}
    </Pressable>
  );
}

function MaterialStyle({ message, theme, helpers, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payload.title}. ${payload.body}`}
      onPress={helpers.actions.tap}
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: Math.max(4, (theme.borderRadius ?? 16) / 2),
        padding: 14,
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: theme.elevation ?? 6,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          onPress={helpers.actions.tap}
          accessibilityRole="button"
          accessibilityLabel={`${payload.title}. ${payload.body}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
        >
          <IconBubble
            iconKey={payload.icon ?? 'system'}
            size={38}
            theme={theme}
            renderIcon={renderIcon}
            message={message}
          />
          <Text numberOfLines={2} style={[titleStyle(theme), { flex: 1 }]}>
            {payload.title}
          </Text>
        </Pressable>
        {message.dismissible ? (
          <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
        ) : null}
      </View>
      <Text style={[bodyStyle(theme), { marginTop: 8 }]}>{payload.body}</Text>
      {payload.actions.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            marginTop: 8,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.borderColor ?? '#E5E7EB',
            paddingTop: 4,
            gap: theme.actionSpacing ?? 8,
          }}
        >
          {payload.actions.map((action) => (
            <TextActionButton
              key={action.id}
              action={action}
              theme={theme}
              onPress={() => helpers.actions.selectAction(action.id)}
            />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function CardStyle({ message, theme, helpers, renderImage, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payload.title}. ${payload.body}`}
      onPress={helpers.actions.tap}
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: theme.borderRadius ?? 16,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: theme.elevation ?? 6,
      }}
    >
      {payload.image ? (
        <InAppImage
          url={payload.image}
          height={theme.imageHeight ?? 180}
          theme={theme}
          renderImage={renderImage}
          message={message}
        />
      ) : null}
      <View style={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <IconBubble
            iconKey={payload.icon ?? 'system'}
            size={38}
            theme={theme}
            renderIcon={renderIcon}
            message={message}
          />
          <View style={{ flex: 1 }}>
            <Text style={titleStyle(theme)}>{payload.title}</Text>
            <Text style={[bodyStyle(theme), { marginTop: 4 }]}>{payload.body}</Text>
          </View>
          {message.dismissible ? (
            <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
          ) : null}
        </View>
        <ActionRow actions={payload.actions} helpers={helpers} theme={theme} />
      </View>
    </Pressable>
  );
}

function PromoStyle({ message, theme, helpers, renderImage, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  const accent = theme.accentColor ?? '#2563EB';
  return (
    <View
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: theme.borderRadius ?? 16,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: (theme.elevation ?? 6) + 2,
      }}
    >
      {payload.image ? (
        <View>
          <InAppImage
            url={payload.image}
            height={Math.round((theme.imageHeight ?? 180) * 1.15)}
            theme={theme}
            renderImage={renderImage}
            message={message}
          />
          {message.dismissible ? (
            <View style={styles.promoClose}>
              <CloseButton
                theme={theme}
                onDismiss={helpers.actions.dismiss}
                background="rgba(0,0,0,0.35)"
                iconColor="#FFFFFF"
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={{ padding: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <IconBubble
            iconKey={payload.icon ?? 'promo'}
            size={32}
            theme={theme}
            useAccent
            renderIcon={renderIcon}
            message={message}
          />
          <Text style={[titleStyle(theme), { flex: 1, fontSize: (theme.titleFontSize ?? 16) + 2 }]}>
            {payload.title}
          </Text>
          {!payload.image && message.dismissible ? (
            <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
          ) : null}
        </View>
        <Text style={[bodyStyle(theme), { marginTop: 10 }]}>{payload.body}</Text>
        {payload.actions.length > 0 ? (
          <View style={{ marginTop: 16, gap: theme.actionSpacing ?? 8 }}>
            {payload.actions.map((action) => (
              <Pressable
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={action.title}
                onPress={() => helpers.actions.selectAction(action.id)}
                style={({ pressed }) => ({
                  height: 46,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: action.destructive
                    ? theme.destructiveColor ?? '#DC2626'
                    : accent,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.onAccentColor ?? '#FFFFFF',
                    fontSize: (theme.actionFontSize ?? 14) + 1,
                    fontWeight: '700',
                  }}
                >
                  {action.title}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function ImageStyleCard({ message, theme, helpers, renderImage, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  const imageHeight = Math.round((theme.imageHeight ?? 180) * 1.3);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payload.title}. ${payload.body}`}
      onPress={helpers.actions.tap}
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: theme.borderRadius ?? 16,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: (theme.elevation ?? 6) + 2,
      }}
    >
      {payload.image ? (
        <InAppImage
          url={payload.image}
          height={imageHeight}
          theme={theme}
          renderImage={renderImage}
          message={message}
        />
      ) : (
        <View
          style={{
            height: imageHeight,
            backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <IconBubble
            iconKey={payload.icon ?? 'system'}
            size={56}
            theme={theme}
            useAccent
            renderIcon={renderIcon}
            message={message}
          />
        </View>
      )}
      <View style={{ padding: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <Text style={[titleStyle(theme), { flex: 1 }]}>{payload.title}</Text>
          {message.dismissible ? (
            <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
          ) : null}
        </View>
        <Text style={[bodyStyle(theme), { marginTop: 6 }]}>{payload.body}</Text>
        <ActionRow actions={payload.actions} helpers={helpers} theme={theme} />
      </View>
    </Pressable>
  );
}

function FullscreenStyle({ message, theme, helpers, renderImage, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  const accent = theme.accentColor ?? '#2563EB';
  return (
    <View
      style={[
        styles.fullscreenInner,
        { backgroundColor: theme.backgroundColor ?? '#FFFFFF', borderRadius: theme.borderRadius ?? 16 },
      ]}
    >
      {message.dismissible ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <CloseButton
            theme={theme}
            onDismiss={helpers.actions.dismiss}
            background={theme.secondaryBackgroundColor}
          />
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingBottom: 12 }}
        showsVerticalScrollIndicator={false}
      >
        {payload.image ? (
          <View style={{ borderRadius: theme.borderRadius ?? 16, overflow: 'hidden', marginBottom: 20 }}>
            <InAppImage
              url={payload.image}
              height={Math.round((theme.imageHeight ?? 180) * 1.2)}
              theme={theme}
              renderImage={renderImage}
              message={message}
            />
          </View>
        ) : (
          <View style={{ alignItems: 'center', marginBottom: 18 }}>
            <IconBubble
              iconKey={payload.icon ?? 'system'}
              size={64}
              theme={theme}
              useAccent
              renderIcon={renderIcon}
              message={message}
            />
          </View>
        )}
        <Text
          style={[
            titleStyle(theme),
            { fontSize: (theme.titleFontSize ?? 16) + 8, lineHeight: ((theme.titleFontSize ?? 16) + 8) * 1.2, textAlign: 'center' },
          ]}
        >
          {payload.title}
        </Text>
        <Text
          style={[
            bodyStyle(theme),
            { fontSize: (theme.bodyFontSize ?? 14) + 2, textAlign: 'center', marginTop: 12 },
          ]}
        >
          {payload.body}
        </Text>
        {payload.actions.length > 0 ? (
          <View style={{ marginTop: 26, gap: 10 }}>
            {payload.actions.map((action) => (
              <Pressable
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={action.title}
                onPress={() => helpers.actions.selectAction(action.id)}
                style={({ pressed }) => ({
                  height: 48,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: action.destructive
                    ? theme.destructiveColor ?? '#DC2626'
                    : accent,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.onAccentColor ?? '#FFFFFF',
                    fontSize: (theme.actionFontSize ?? 14) + 1,
                    fontWeight: '600',
                  }}
                >
                  {action.title}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function ChatStyle({ message, theme, helpers, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  return (
    <View
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: theme.borderRadius ?? 16,
        padding: 14,
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: theme.elevation ?? 6,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconBubble
          iconKey={payload.icon ?? 'chat'}
          size={38}
          theme={theme}
          renderIcon={renderIcon}
          message={message}
        />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={titleStyle(theme)}>
            {payload.title}
          </Text>
          <Text style={[bodyStyle(theme), { fontSize: (theme.bodyFontSize ?? 14) - 2 }]}>
            New message
          </Text>
        </View>
        {message.dismissible ? (
          <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${payload.title}. ${payload.body}`}
        onPress={helpers.actions.tap}
        style={{
          marginTop: 12,
          backgroundColor: theme.secondaryBackgroundColor ?? '#F4F5F7',
          borderRadius: Math.max(8, (theme.borderRadius ?? 16) - 4),
          borderBottomLeftRadius: 4,
          padding: 12,
        }}
      >
        <Text style={[bodyStyle(theme), { color: theme.textColor ?? '#111827' }]}>{payload.body}</Text>
      </Pressable>
      <ActionRow actions={payload.actions} helpers={helpers} theme={theme} />
    </View>
  );
}

function OrderStyle({ message, theme, helpers, renderImage, renderIcon }: StyleProps): React.ReactElement {
  const payload = message.payload;
  const orderId = payload.data.order_id ?? payload.data.orderId;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payload.title}. ${payload.body}`}
      onPress={helpers.actions.tap}
      style={{
        backgroundColor: theme.backgroundColor ?? '#FFFFFF',
        borderRadius: theme.borderRadius ?? 16,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: theme.elevation ?? 6,
      }}
    >
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 4, backgroundColor: theme.accentColor ?? '#2563EB' }} />
        <View style={{ flex: 1, padding: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconBubble
              iconKey={payload.icon ?? 'order'}
              size={38}
              theme={theme}
              renderIcon={renderIcon}
              message={message}
            />
            <View style={{ flex: 1 }}>
              <Text style={titleStyle(theme)}>{payload.title}</Text>
              {orderId ? (
                <Text
                  style={[
                    bodyStyle(theme),
                    { fontSize: (theme.bodyFontSize ?? 14) - 2, color: theme.accentColor ?? '#2563EB', fontWeight: '600' },
                  ]}
                >
                  Order #{orderId}
                </Text>
              ) : null}
            </View>
            {message.dismissible ? (
              <CloseButton theme={theme} onDismiss={helpers.actions.dismiss} />
            ) : null}
          </View>
          <Text style={[bodyStyle(theme), { marginTop: 8 }]}>{payload.body}</Text>
          {payload.image ? (
            <View style={{ marginTop: 10, borderRadius: 10, overflow: 'hidden' }}>
              <InAppImage
                url={payload.image}
                height={Math.round((theme.imageHeight ?? 180) * 0.8)}
                theme={theme}
                renderImage={renderImage}
                message={message}
              />
            </View>
          ) : null}
          <ActionRow actions={payload.actions} helpers={helpers} theme={theme} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
export function useNotificationManagerInApp(
  controller: NotificationManagerInAppController,
): NotificationManagerInAppMessage | null {
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const [current, setCurrent] = useState<NotificationManagerInAppMessage | null>(snapshot.current);
  useEffect(() => {
    setCurrent(snapshot.current);
  }, [snapshot]);
  return current;
}
