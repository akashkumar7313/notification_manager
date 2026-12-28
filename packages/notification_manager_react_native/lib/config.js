"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_IN_APP_THEME = void 0;
exports.resolveInAppConfig = resolveInAppConfig;
exports.resolveConfig = resolveConfig;
exports.toNativeConfig = toNativeConfig;
const notification_manager_protocol_1 = require("notification-manager-protocol");
exports.DEFAULT_IN_APP_THEME = {
    backgroundColor: '#FFFFFF',
    secondaryBackgroundColor: '#F4F5F7',
    accentColor: '#2563EB',
    onAccentColor: '#FFFFFF',
    textColor: '#111827',
    secondaryTextColor: '#6B7280',
    closeButtonColor: '#6B7280',
    destructiveColor: '#DC2626',
    successColor: '#16A34A',
    warningColor: '#D97706',
    borderColor: '#E5E7EB',
    barrierColor: 'rgba(0, 0, 0, 0.45)',
    borderRadius: 16,
    elevation: 6,
    margin: 12,
    maxWidth: 520,
    titleFontSize: 16,
    bodyFontSize: 14,
    actionFontSize: 14,
    imageHeight: 180,
    closeIconSize: 22,
    actionSpacing: 8,
};
function resolveInAppConfig(config = {}) {
    const animation = {
        type: config.animation?.type ?? 'slide',
        durationMs: Math.max(0, config.animation?.durationMs ?? 250),
    };
    const theme = {
        ...exports.DEFAULT_IN_APP_THEME,
        ...(config.theme ?? {}),
    };
    if (config.theme?.fontFamily === undefined) {
        delete theme.fontFamily;
    }
    return {
        enabled: config.enabled ?? true,
        maxQueue: Math.max(0, config.maxQueue ?? 4),
        defaultPosition: config.defaultPosition ?? 'top',
        defaultDurationMs: Math.max(0, config.defaultDurationMs ?? 5000),
        defaultDismissible: config.defaultDismissible ?? true,
        animation: {
            type: animation.type,
            durationMs: animation.durationMs,
        },
        theme,
        pauseWhenBackgrounded: config.pauseWhenBackgrounded ?? true,
    };
}
function resolveConfig(config = {}) {
    return {
        appName: config.appName ?? 'Notification Manager',
        firebaseEnabled: config.firebaseEnabled ?? true,
        autoRequestPermission: config.autoRequestPermission ?? false,
        allowInsecureUrls: config.allowInsecureUrls ?? false,
        allowedLinkSchemes: [...(config.allowedLinkSchemes ?? [])],
        defaultChannelId: config.defaultChannelId ?? notification_manager_protocol_1.NOTIFICATION_MANAGER_DEFAULT_CHANNEL_ID,
        defaultChannelName: config.defaultChannelName ?? 'General notifications',
        defaultChannelDescription: config.defaultChannelDescription ?? 'General notifications',
        channels: [...(config.channels ?? [])],
        defaultIcon: config.defaultIcon ?? 'ic_notification',
        notificationColor: config.notificationColor ?? null,
        dedupWindowMs: Math.max(0, config.dedupWindowMs ?? 5 * 60 * 1000),
        showSystemNotificationInForeground: config.showSystemNotificationInForeground ?? false,
        inApp: resolveInAppConfig(config.inApp),
        navigation: {
            fallbackRoute: config.navigation?.fallbackRoute,
            fallbackParams: { ...(config.navigation?.fallbackParams ?? {}) },
            maxPending: Math.max(1, config.navigation?.maxPending ?? 10),
        },
        inbox: {
            enabled: config.inbox?.enabled ?? true,
            maxItems: Math.max(1, config.inbox?.maxItems ?? 200),
            storageKey: config.inbox?.storageKey ?? 'notification_manager_inbox_v1',
            sync: config.inbox?.sync,
        },
        audio: {
            enabled: config.audio?.enabled ?? true,
            allowInsecureUrls: (config.audio?.allowInsecureUrls ?? false) ||
                (config.allowInsecureUrls ?? false),
            maxCacheBytes: Math.max(0, config.audio?.maxCacheBytes ?? 64 * 1024 * 1024),
            maxFileBytes: Math.max(1024, config.audio?.maxFileBytes ?? 25 * 1024 * 1024),
        },
        fiam: { enabled: config.fiam?.enabled ?? true },
        onEvent: config.onEvent,
    };
}
/** Map sent to the native engines through `initialize`. */
function toNativeConfig(config) {
    return {
        defaultChannelId: config.defaultChannelId,
        defaultChannelName: config.defaultChannelName,
        defaultChannelDescription: config.defaultChannelDescription,
        defaultIcon: config.defaultIcon,
        notificationColor: config.notificationColor,
        dedupWindowMs: config.dedupWindowMs,
        channels: config.channels,
        audio: {
            maxCacheBytes: config.audio.maxCacheBytes,
            maxFileBytes: config.audio.maxFileBytes,
            allowInsecureUrls: config.audio.allowInsecureUrls,
            enabled: config.audio.enabled,
        },
        allowInsecureUrls: config.allowInsecureUrls,
    };
}
