import React from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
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
    renderIcon?: (iconKey: string, size: number, color: string, message: NotificationManagerInAppMessage) => React.ReactNode;
    style?: StyleProp<ViewStyle>;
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
export declare function NotificationManagerInAppHost(props: NotificationManagerInAppHostProps): React.ReactElement;
/** @internal configured by index.ts to avoid a circular import. */
export declare function setNotificationManagerSharedResolver(resolver: () => NotificationManager | null): void;
export declare function useNotificationManagerInApp(controller: NotificationManagerInAppController): NotificationManagerInAppMessage | null;
