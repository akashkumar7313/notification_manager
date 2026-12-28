"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FirebaseFIAMBackend = exports.FirebaseMessagingTransport = exports.NotificationManagerTransportError = void 0;
/** Error raised by a push transport, tagged with the lifecycle stage. */
class NotificationManagerTransportError extends Error {
    constructor(stage, code, message) {
        super(message ?? `NotificationManager transport error at ${stage}: ${code}`);
        this.stage = stage;
        this.code = code;
        this.name = 'NotificationManagerTransportError';
    }
}
exports.NotificationManagerTransportError = NotificationManagerTransportError;
function loadModule(name) {
    try {
        // Optional peer dependency: resolved lazily so the SDK works without it.
        const mod = require(name);
        return mod && typeof mod === 'object' ? mod : null;
    }
    catch {
        return null;
    }
}
function errorCode(error) {
    if (error && typeof error === 'object' && 'code' in error) {
        const code = error.code;
        if (typeof code === 'string' && code.length > 0)
            return code;
    }
    return error instanceof Error ? error.name : 'unknown_error';
}
/**
 * Default push transport backed by `@react-native-firebase/messaging`.
 *
 * Both `@react-native-firebase/app` and `@react-native-firebase/messaging`
 * are optional peer dependencies. The transport reports missing packages or
 * missing native configuration as [NotificationManagerTransportError] values so the SDK
 * keeps working for local notifications, in-app UI, inbox and audio.
 */
class FirebaseMessagingTransport {
    /** `options.module` is a test seam for injecting a messaging module. */
    constructor(options = {}) {
        this.options = options;
        this.messaging = null;
        this.module = null;
        this.unsubscribers = [];
    }
    async initialize() {
        try {
            let messagingModule;
            if (this.options.module) {
                messagingModule = this.options.module;
            }
            else {
                const appModule = loadModule('@react-native-firebase/app');
                messagingModule = loadModule('@react-native-firebase/messaging');
                if (!appModule || !messagingModule) {
                    throw new NotificationManagerTransportError('firebase_init', 'firebase_unavailable');
                }
            }
            this.module = messagingModule;
            this.messaging = messagingModule.getMessaging(this.options.app);
        }
        catch (error) {
            if (error instanceof NotificationManagerTransportError)
                throw error;
            throw new NotificationManagerTransportError('firebase_init', errorCode(error));
        }
    }
    requireMessaging() {
        if (!this.module || !this.messaging) {
            throw new NotificationManagerTransportError('firebase_init', 'not_initialized');
        }
        return { module: this.module, messaging: this.messaging };
    }
    async getToken() {
        const { module, messaging } = this.requireMessaging();
        try {
            const token = await module.getToken(messaging);
            return typeof token === 'string' && token.length > 0 ? token : null;
        }
        catch (error) {
            throw new NotificationManagerTransportError('token', errorCode(error));
        }
    }
    onTokenRefresh(listener) {
        const { module, messaging } = this.requireMessaging();
        const unsubscribe = module.onTokenRefresh(messaging, (token) => {
            if (typeof token === 'string' && token.length > 0)
                listener(token);
        });
        this.track(unsubscribe);
        return unsubscribe;
    }
    onMessage(listener) {
        const { module, messaging } = this.requireMessaging();
        const unsubscribe = module.onMessage(messaging, (message) => {
            if (message && typeof message === 'object')
                listener(message);
        });
        this.track(unsubscribe);
        return unsubscribe;
    }
    onMessageOpenedApp(listener) {
        const { module, messaging } = this.requireMessaging();
        const unsubscribe = module.onNotificationOpenedApp(messaging, (message) => {
            if (message && typeof message === 'object')
                listener(message);
        });
        this.track(unsubscribe);
        return unsubscribe;
    }
    async getInitialMessage() {
        const { module, messaging } = this.requireMessaging();
        try {
            const message = await module.getInitialNotification(messaging);
            return message && typeof message === 'object' ? message : null;
        }
        catch (error) {
            throw new NotificationManagerTransportError('initial_message', errorCode(error));
        }
    }
    async requestPermission() {
        const { module, messaging } = this.requireMessaging();
        try {
            const settings = await module.requestPermission(messaging);
            return mapAuthorizationStatus(module, settings.authorizationStatus);
        }
        catch (error) {
            throw new NotificationManagerTransportError('permission', errorCode(error));
        }
    }
    async getPermissionStatus() {
        const { module, messaging } = this.requireMessaging();
        try {
            return mapAuthorizationStatus(module, await module.hasPermission(messaging));
        }
        catch (error) {
            throw new NotificationManagerTransportError('permission', errorCode(error));
        }
    }
    track(unsubscribe) {
        this.unsubscribers.push(unsubscribe);
    }
    async dispose() {
        for (const unsubscribe of this.unsubscribers) {
            try {
                unsubscribe();
            }
            catch {
                // Ignore listener teardown failures.
            }
        }
        this.unsubscribers = [];
        this.messaging = null;
        this.module = null;
    }
}
exports.FirebaseMessagingTransport = FirebaseMessagingTransport;
function mapAuthorizationStatus(module, status) {
    const map = module.AuthorizationStatus;
    if (!map)
        return 'denied';
    if (status === map.AUTHORIZED || status === map.EPHEMERAL)
        return 'granted';
    if (status === map.PROVISIONAL)
        return 'provisional';
    if (status === map.NOT_DETERMINED)
        return 'not_determined';
    return 'denied';
}
class FirebaseFIAMBackend {
    constructor() {
        this.fiam = null;
        this.module = null;
    }
    async initialize() {
        const module = loadModule('@react-native-firebase/in-app-messaging');
        const appModule = loadModule('@react-native-firebase/app');
        if (!module || !appModule) {
            throw new NotificationManagerTransportError('fiam', 'fiam_unavailable');
        }
        this.module = module;
        try {
            this.fiam = module.getInAppMessaging();
        }
        catch (error) {
            throw new NotificationManagerTransportError('fiam', errorCode(error));
        }
    }
    requireFiam() {
        if (!this.module || !this.fiam) {
            throw new NotificationManagerTransportError('fiam', 'fiam_not_initialized');
        }
        return { module: this.module, fiam: this.fiam };
    }
    async triggerEvent(eventName) {
        const { module, fiam } = this.requireFiam();
        await module.triggerEvent(fiam, eventName);
    }
    async setMessagesSuppressed(suppressed) {
        const { module, fiam } = this.requireFiam();
        await module.setMessagesDisplaySuppressed(fiam, suppressed);
    }
    async setAutomaticDataCollectionEnabled(enabled) {
        const { module, fiam } = this.requireFiam();
        await module.setAutomaticDataCollectionEnabled(fiam, enabled);
    }
    dispose() {
        this.fiam = null;
        this.module = null;
    }
}
exports.FirebaseFIAMBackend = FirebaseFIAMBackend;
