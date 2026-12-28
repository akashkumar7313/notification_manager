"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationManager = exports.msToIso = exports.NotificationManager = exports.NotificationManagerTransportError = exports.FirebaseMessagingTransport = exports.FirebaseFIAMBackend = exports.NotificationManagerFIAM = exports.useNotificationManagerInApp = exports.NotificationManagerInAppHost = exports.normalizeNotificationManagerInAppStyle = exports.NotificationManagerInAppController = exports.normalizeNativeAudioState = exports.isActiveAudioStatus = exports.audioProgress = exports.NotificationManagerAudioController = exports.schemeOf = exports.isEmptyTarget = exports.parseNotificationManagerDeepLink = exports.NotificationManagerReactNavigationAdapter = exports.NotificationManagerNavigationManager = exports.createDefaultInboxStore = exports.NotificationManagerAsyncStorageInboxStore = exports.NotificationManagerKeyValueInboxStore = exports.NotificationManagerMemoryInboxStore = exports.NotificationManagerInboxManager = exports.NOTIFICATION_MANAGER_METHOD_CHANNEL = exports.InMemoryNativeBridge = exports.ReactNativeNativeBridge = exports.NotificationManagerNativeError = exports.NotificationManagerDeduplicator = exports.NotificationManagerEventBus = exports.toNativeConfig = exports.resolveInAppConfig = exports.resolveConfig = exports.DEFAULT_IN_APP_THEME = exports.NotificationManagerEventNames = void 0;
exports.getNotificationManager = getNotificationManager;
__exportStar(require("./types"), exports);
var notification_manager_protocol_1 = require("notification-manager-protocol");
Object.defineProperty(exports, "NotificationManagerEventNames", { enumerable: true, get: function () { return notification_manager_protocol_1.NotificationManagerEventNames; } });
var config_1 = require("./config");
Object.defineProperty(exports, "DEFAULT_IN_APP_THEME", { enumerable: true, get: function () { return config_1.DEFAULT_IN_APP_THEME; } });
Object.defineProperty(exports, "resolveConfig", { enumerable: true, get: function () { return config_1.resolveConfig; } });
Object.defineProperty(exports, "resolveInAppConfig", { enumerable: true, get: function () { return config_1.resolveInAppConfig; } });
Object.defineProperty(exports, "toNativeConfig", { enumerable: true, get: function () { return config_1.toNativeConfig; } });
var events_1 = require("./events");
Object.defineProperty(exports, "NotificationManagerEventBus", { enumerable: true, get: function () { return events_1.NotificationManagerEventBus; } });
var dedup_1 = require("./dedup");
Object.defineProperty(exports, "NotificationManagerDeduplicator", { enumerable: true, get: function () { return dedup_1.NotificationManagerDeduplicator; } });
var native_1 = require("./native");
Object.defineProperty(exports, "NotificationManagerNativeError", { enumerable: true, get: function () { return native_1.NotificationManagerNativeError; } });
Object.defineProperty(exports, "ReactNativeNativeBridge", { enumerable: true, get: function () { return native_1.ReactNativeNativeBridge; } });
Object.defineProperty(exports, "InMemoryNativeBridge", { enumerable: true, get: function () { return native_1.InMemoryNativeBridge; } });
Object.defineProperty(exports, "NOTIFICATION_MANAGER_METHOD_CHANNEL", { enumerable: true, get: function () { return native_1.NOTIFICATION_MANAGER_METHOD_CHANNEL; } });
var inbox_1 = require("./inbox");
Object.defineProperty(exports, "NotificationManagerInboxManager", { enumerable: true, get: function () { return inbox_1.NotificationManagerInboxManager; } });
Object.defineProperty(exports, "NotificationManagerMemoryInboxStore", { enumerable: true, get: function () { return inbox_1.NotificationManagerMemoryInboxStore; } });
Object.defineProperty(exports, "NotificationManagerKeyValueInboxStore", { enumerable: true, get: function () { return inbox_1.NotificationManagerKeyValueInboxStore; } });
Object.defineProperty(exports, "NotificationManagerAsyncStorageInboxStore", { enumerable: true, get: function () { return inbox_1.NotificationManagerAsyncStorageInboxStore; } });
Object.defineProperty(exports, "createDefaultInboxStore", { enumerable: true, get: function () { return inbox_1.createDefaultInboxStore; } });
var navigation_1 = require("./navigation");
Object.defineProperty(exports, "NotificationManagerNavigationManager", { enumerable: true, get: function () { return navigation_1.NotificationManagerNavigationManager; } });
Object.defineProperty(exports, "NotificationManagerReactNavigationAdapter", { enumerable: true, get: function () { return navigation_1.NotificationManagerReactNavigationAdapter; } });
Object.defineProperty(exports, "parseNotificationManagerDeepLink", { enumerable: true, get: function () { return navigation_1.parseNotificationManagerDeepLink; } });
Object.defineProperty(exports, "isEmptyTarget", { enumerable: true, get: function () { return navigation_1.isEmptyTarget; } });
Object.defineProperty(exports, "schemeOf", { enumerable: true, get: function () { return navigation_1.schemeOf; } });
var audio_1 = require("./audio");
Object.defineProperty(exports, "NotificationManagerAudioController", { enumerable: true, get: function () { return audio_1.NotificationManagerAudioController; } });
Object.defineProperty(exports, "audioProgress", { enumerable: true, get: function () { return audio_1.audioProgress; } });
Object.defineProperty(exports, "isActiveAudioStatus", { enumerable: true, get: function () { return audio_1.isActiveAudioStatus; } });
Object.defineProperty(exports, "normalizeNativeAudioState", { enumerable: true, get: function () { return audio_1.normalizeNativeAudioState; } });
var inAppController_1 = require("./inAppController");
Object.defineProperty(exports, "NotificationManagerInAppController", { enumerable: true, get: function () { return inAppController_1.NotificationManagerInAppController; } });
Object.defineProperty(exports, "normalizeNotificationManagerInAppStyle", { enumerable: true, get: function () { return inAppController_1.normalizeNotificationManagerInAppStyle; } });
var inAppHost_1 = require("./inAppHost");
Object.defineProperty(exports, "NotificationManagerInAppHost", { enumerable: true, get: function () { return inAppHost_1.NotificationManagerInAppHost; } });
Object.defineProperty(exports, "useNotificationManagerInApp", { enumerable: true, get: function () { return inAppHost_1.useNotificationManagerInApp; } });
var fiam_1 = require("./fiam");
Object.defineProperty(exports, "NotificationManagerFIAM", { enumerable: true, get: function () { return fiam_1.NotificationManagerFIAM; } });
var push_1 = require("./push");
Object.defineProperty(exports, "FirebaseFIAMBackend", { enumerable: true, get: function () { return push_1.FirebaseFIAMBackend; } });
Object.defineProperty(exports, "FirebaseMessagingTransport", { enumerable: true, get: function () { return push_1.FirebaseMessagingTransport; } });
Object.defineProperty(exports, "NotificationManagerTransportError", { enumerable: true, get: function () { return push_1.NotificationManagerTransportError; } });
var notificationManager_1 = require("./notificationManager");
Object.defineProperty(exports, "NotificationManager", { enumerable: true, get: function () { return notificationManager_1.NotificationManager; } });
var notificationManager_2 = require("./notificationManager");
Object.defineProperty(exports, "msToIso", { enumerable: true, get: function () { return notificationManager_2.msToIso; } });
const notificationManager_3 = require("./notificationManager");
const inAppHost_2 = require("./inAppHost");
(0, inAppHost_2.setNotificationManagerSharedResolver)(() => notificationManager_3.NotificationManager.shared);
/**
 * Shared NotificationManager instance. Equivalent to Flutter's `NotificationManager.instance`.
 *
 * ```ts
 * import { notificationManager } from 'notification-manager-react-native';
 * await notificationManager.configure({ appName: 'My app' });
 * ```
 */
exports.notificationManager = notificationManager_3.NotificationManager.shared;
/** Returns the shared NotificationManager instance (same as `notificationManager` / `NotificationManager.shared`). */
function getNotificationManager() {
    return notificationManager_3.NotificationManager.shared;
}
