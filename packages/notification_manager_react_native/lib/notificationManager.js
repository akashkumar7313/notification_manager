"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManager = void 0;
exports.msToIso = msToIso;
const notification_manager_protocol_1 = require("notification-manager-protocol");
const audio_1 = require("./audio");
const config_1 = require("./config");
const dedup_1 = require("./dedup");
const events_1 = require("./events");
const fiam_1 = require("./fiam");
const inAppController_1 = require("./inAppController");
const inbox_1 = require("./inbox");
const native_1 = require("./native");
const navigation_1 = require("./navigation");
const push_1 = require("./push");
function toDate(value) {
    if (value instanceof Date)
        return value;
    return new Date(value);
}
function msToIso(value) {
    return (value instanceof Date ? value : new Date(value)).toISOString();
}
function asRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : null;
}
function errorCode(error) {
    if (error && typeof error === 'object' && 'code' in error) {
        const code = error.code;
        if (typeof code === 'string' && code.length > 0)
            return code;
    }
    if (error instanceof Error)
        return error.name;
    return typeof error;
}
/**
 * NotificationManager SDK entry point for React Native.
 *
 * Apps normally use the shared `notificationManager` instance:
 *
 * ```ts
 * await notificationManager.configure({ appName: 'My app' });
 * notificationManager.on((event) => console.log(event.name));
 * ```
 *
 * Tests and multi-instance setups construct `new NotificationManager({ bridge, transport,
 * inboxStore, clock })`. Each instance must be configured exactly once.
 */
class NotificationManager {
    /** Shared SDK instance used by applications. */
    static get shared() {
        if (!NotificationManager.sharedInstance)
            NotificationManager.sharedInstance = new NotificationManager();
        return NotificationManager.sharedInstance;
    }
    constructor(options = {}) {
        this.configValue = null;
        this.rawConfig = null;
        this.options = {};
        this.dedup = null;
        this.inboxManager = null;
        this.navigationManager = null;
        this.inAppController = null;
        this.audioController = null;
        this.pendingAdapters = [];
        this.cleanups = [];
        this.recentTaps = new Map();
        this.transportInstance = null;
        this.fiamBackend = null;
        this.configured = false;
        this.disposed = false;
        this.transportReady = false;
        this.tokenValue = null;
        this.permissionValue = 'not_determined';
        this.bridge = options.bridge ?? new native_1.ReactNativeNativeBridge();
        this.customTransport = options.transport;
        this.customInboxStore = options.inboxStore;
        this.clock = options.clock ?? (() => new Date());
        this.tokenTimeoutMs = Math.max(100, options.tokenTimeoutMs ?? 10000);
        this.bus = new events_1.NotificationManagerEventBus({
            historySize: 100,
            onEvent: (event) => {
                try {
                    this.configValue?.onEvent?.(event);
                }
                catch {
                    // Consumer callbacks must never break SDK internals.
                }
            },
        });
        this.fiamController = new fiam_1.NotificationManagerFIAM({ events: this.bus });
    }
    // -------------------------------------------------------------------------
    // State accessors
    // -------------------------------------------------------------------------
    get isConfigured() {
        return this.configured;
    }
    get config() {
        if (!this.rawConfig) {
            throw new Error('NotificationManager is not configured. Call await notificationManager.configure(...) first.');
        }
        return this.rawConfig;
    }
    get events() {
        return this.bus;
    }
    /** Subscribe to every SDK event. Returns an unsubscribe function. */
    on(listener) {
        return this.bus.on(listener);
    }
    get inbox() {
        return this.require(this.inboxManager, 'inbox');
    }
    get navigation() {
        return this.require(this.navigationManager, 'navigation');
    }
    get inApp() {
        return this.require(this.inAppController, 'inApp');
    }
    get audio() {
        return this.require(this.audioController, 'audio');
    }
    get fiam() {
        return this.fiamController;
    }
    /** Current FCM registration token, when a push transport is available. */
    get deviceToken() {
        return this.tokenValue;
    }
    get permissionStatus() {
        return this.permissionValue;
    }
    /** Whether the push transport initialised successfully. */
    get pushAvailable() {
        return this.transportReady;
    }
    // -------------------------------------------------------------------------
    // Configuration
    // -------------------------------------------------------------------------
    /**
     * Initialises the SDK: native engines, inbox persistence, cold-start
     * notification, push transport and Firebase In-App Messaging. Never throws
     * for native/Firebase failures; those are reported as
     * `notification_delivery_error` events and local features stay available.
     */
    async configure(config = {}) {
        if (this.disposed)
            throw new Error('This NotificationManager instance was disposed.');
        if (this.rawConfig) {
            throw new Error('NotificationManager is already configured. configure() may only be called once per instance.');
        }
        const resolved = (0, config_1.resolveConfig)(config);
        this.rawConfig = config;
        this.configValue = resolved;
        this.options = {
            allowInsecureUrls: resolved.allowInsecureUrls,
            allowedLinkSchemes: [...resolved.allowedLinkSchemes],
        };
        this.dedup = new dedup_1.NotificationManagerDeduplicator(resolved.dedupWindowMs, () => this.clock().getTime());
        const inboxStore = this.customInboxStore ??
            (await (0, inbox_1.createDefaultInboxStore)(resolved.inbox.storageKey));
        const inbox = new inbox_1.NotificationManagerInboxManager({
            store: inboxStore,
            events: this.bus,
            sync: resolved.inbox.sync,
            maxItems: resolved.inbox.maxItems,
            storageKey: resolved.inbox.storageKey,
            enabled: resolved.inbox.enabled,
            clock: this.clock,
        });
        this.inboxManager = inbox;
        const navigation = new navigation_1.NotificationManagerNavigationManager({
            config: resolved.navigation,
            events: this.bus,
            clock: () => this.clock().getTime(),
        });
        this.navigationManager = navigation;
        for (const adapter of this.pendingAdapters)
            navigation.addAdapter(adapter);
        this.pendingAdapters.length = 0;
        const inApp = new inAppController_1.NotificationManagerInAppController({
            config: config.inApp,
            events: this.bus,
            clock: () => this.clock().getTime(),
        });
        inApp.onTap = (payload) => {
            void this.processClick(payload, { via: 'in_app', coldStart: false });
        };
        inApp.onAction = (payload, action) => {
            void this.processClick(payload, {
                actionId: action.id,
                via: 'in_app',
                coldStart: false,
            });
        };
        this.inAppController = inApp;
        this.audioController = new audio_1.NotificationManagerAudioController({
            bridge: this.bridge,
            events: this.bus,
            config: resolved.audio,
            allowInsecureUrls: resolved.allowInsecureUrls,
        });
        let nativeReady = false;
        try {
            await this.bridge.initialize((0, config_1.toNativeConfig)(resolved));
            nativeReady = true;
        }
        catch (error) {
            this.emitDeliveryError('native_init', errorCode(error));
        }
        try {
            const unsubscribe = this.bridge.addListener((event) => {
                void this.handleNativeEvent(event);
            });
            this.cleanups.push(unsubscribe);
        }
        catch (error) {
            this.emitDeliveryError('native_events', errorCode(error));
        }
        await inbox.load();
        let initialLocal = null;
        if (nativeReady) {
            try {
                initialLocal = await this.bridge.getInitialNotification();
            }
            catch (error) {
                this.emitDeliveryError('initial_notification', errorCode(error));
            }
        }
        let initialRemote = null;
        if (resolved.firebaseEnabled) {
            const transport = this.customTransport === undefined
                ? new push_1.FirebaseMessagingTransport()
                : this.customTransport;
            if (transport) {
                this.transportInstance = transport;
                try {
                    await transport.initialize();
                    this.transportReady = true;
                }
                catch (error) {
                    const stage = error && typeof error === 'object' && 'stage' in error
                        ? String(error.stage)
                        : 'firebase_init';
                    this.emitDeliveryError(stage, errorCode(error));
                }
                if (this.transportReady) {
                    this.subscribeTransport(transport);
                    try {
                        const token = await this.withTimeout(transport.getToken());
                        if (token && token.length > 0) {
                            this.tokenValue = token;
                            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.tokenGenerated, {
                                attributes: { token_length: token.length },
                            });
                        }
                    }
                    catch (error) {
                        const code = error instanceof Error && error.message === 'timeout'
                            ? 'timeout'
                            : errorCode(error);
                        this.emitDeliveryError('token', code);
                    }
                    try {
                        initialRemote = await transport.getInitialMessage();
                    }
                    catch (error) {
                        this.emitDeliveryError('initial_message', errorCode(error));
                    }
                    if (resolved.fiam.enabled) {
                        try {
                            const backend = new push_1.FirebaseFIAMBackend();
                            await backend.initialize();
                            this.fiamBackend = backend;
                            this.fiamController.attach(backend);
                        }
                        catch (error) {
                            this.emitDeliveryError('fiam', errorCode(error));
                        }
                    }
                }
            }
        }
        this.configured = true;
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.sdkInitialized, {
            attributes: {
                platform: 'react_native',
                native: nativeReady,
                push: this.transportReady,
                inbox: resolved.inbox.enabled,
                fiam: this.fiamController.isAvailable,
            },
        });
        // Cold-start taps: a local notification tap is handled first, then a
        // remote notification that launched the app. Click dedup makes handling
        // both harmless when they refer to the same notification.
        if (initialLocal) {
            await this.handleNativeEvent(initialLocal);
        }
        if (initialRemote) {
            await this.handleRemoteOpen(initialRemote, true);
        }
        if (resolved.autoRequestPermission) {
            setTimeout(() => {
                if (!this.disposed)
                    void this.requestPermission();
            }, 0);
        }
    }
    withTimeout(promise) {
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled)
                    return;
                settled = true;
                reject(new Error('timeout'));
            }, this.tokenTimeoutMs);
            promise.then((value) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(timer);
                resolve(value);
            }, (error) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(timer);
                reject(error);
            });
        });
    }
    // -------------------------------------------------------------------------
    // Permissions
    // -------------------------------------------------------------------------
    async requestPermission() {
        this.assertConfigured();
        let status;
        const transport = this.transportInstance;
        if (this.transportReady && transport) {
            try {
                status = await transport.requestPermission();
            }
            catch (error) {
                this.emitDeliveryError('permission', errorCode(error));
                status = await this.platformPermission();
            }
        }
        else {
            status = await this.platformPermission();
        }
        this.permissionValue = status;
        if (status === 'granted' || status === 'provisional') {
            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.permissionGranted, {
                attributes: { status },
            });
        }
        else if (status === 'denied') {
            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.permissionDenied, {
                attributes: { status },
            });
        }
        return status;
    }
    async platformPermission() {
        try {
            return await this.bridge.requestPermission();
        }
        catch (error) {
            this.emitDeliveryError('permission', errorCode(error));
            return 'not_determined';
        }
    }
    /** Reads the current permission status from the OS. */
    async getPermissionStatus() {
        this.assertConfigured();
        try {
            const status = await this.bridge.getPermissionStatus();
            this.permissionValue = status;
            return status;
        }
        catch (error) {
            this.emitDeliveryError('permission_status', errorCode(error));
            return this.permissionValue;
        }
    }
    /** Opens the OS notification settings for this app. */
    async openNotificationSettings() {
        this.assertConfigured();
        try {
            await this.bridge.openNotificationSettings();
            return true;
        }
        catch (error) {
            this.emitDeliveryError('open_settings', errorCode(error));
            return false;
        }
    }
    // -------------------------------------------------------------------------
    // Local notifications
    // -------------------------------------------------------------------------
    /**
     * Shows a local notification immediately through the native engine. The
     * engine deduplicates unscheduled notifications with the same payload id
     * within the dedup window. Never throws.
     */
    async showLocalNotification(payload, _options = {}) {
        this.assertConfigured();
        const invalid = this.validatePayload(payload);
        if (invalid !== null) {
            this.emitDeliveryError('validate', invalid, payload.id);
            return { displayed: false, deduped: false, error: invalid };
        }
        try {
            const result = await this.bridge.showLocalNotification({
                payload: payload,
            });
            if (result.displayed) {
                await this.inbox.addPayload(payload, {
                    source: notification_manager_protocol_1.NotificationManagerInboxSource.local,
                });
                this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationDisplayed, {
                    notificationId: payload.id,
                    attributes: {
                        source: 'local',
                        style: (0, notification_manager_protocol_1.effectiveStyle)(payload),
                        type: payload.type,
                    },
                });
            }
            else if (result.error) {
                this.emitDeliveryError('show_local', result.error, payload.id);
            }
            return result;
        }
        catch (error) {
            const code = errorCode(error);
            this.emitDeliveryError('show_local', code, payload.id);
            return { displayed: false, deduped: false, error: code };
        }
    }
    /**
     * Schedules a local notification for the absolute instant `when`.
     * Scheduling the same payload id again replaces the pending notification.
     */
    async scheduleLocalNotification(payload, when) {
        this.assertConfigured();
        const invalid = this.validatePayload(payload);
        if (invalid !== null) {
            this.emitDeliveryError('validate', invalid, payload.id);
            return false;
        }
        const scheduledAt = toDate(when);
        if (Number.isNaN(scheduledAt.getTime())) {
            this.emitDeliveryError('schedule_local', 'invalid_schedule_time', payload.id);
            return false;
        }
        const scheduledAtMs = scheduledAt.getTime();
        try {
            await this.bridge.scheduleLocalNotification({
                payload: payload,
                scheduled_at_ms: scheduledAtMs,
            });
        }
        catch (error) {
            this.emitDeliveryError('schedule_local', errorCode(error), payload.id);
            return false;
        }
        await this.inbox.addPayload(payload, { source: notification_manager_protocol_1.NotificationManagerInboxSource.local });
        const delayMs = Math.max(0, scheduledAtMs - this.clock().getTime());
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationScheduled, {
            notificationId: payload.id,
            attributes: {
                scheduled_at_ms: scheduledAtMs,
                delay_ms: delayMs,
                type: payload.type,
            },
        });
        return true;
    }
    /** Cancels a pending scheduled notification with `id`. */
    async cancelLocalNotification(id) {
        this.assertConfigured();
        if (!id) {
            this.emitDeliveryError('cancel_local', 'invalid_id');
            return false;
        }
        try {
            await this.bridge.cancelLocalNotification(id);
        }
        catch (error) {
            this.emitDeliveryError('cancel_local', errorCode(error), id);
            return false;
        }
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationScheduleCanceled, {
            notificationId: id,
            attributes: { scope: 'single' },
        });
        return true;
    }
    /** Cancels every pending local notification and displayed one. */
    async cancelAllLocalNotifications() {
        this.assertConfigured();
        try {
            await this.bridge.cancelAllLocalNotifications();
        }
        catch (error) {
            this.emitDeliveryError('cancel_all_local', errorCode(error));
            return false;
        }
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationScheduleCanceled, {
            attributes: { scope: 'all' },
        });
        return true;
    }
    /** Lists pending scheduled notifications, sorted by delivery time. */
    async getPendingLocalNotifications() {
        this.assertConfigured();
        try {
            const raw = await this.bridge.getPendingLocalNotifications();
            const result = [];
            for (const entry of raw) {
                const payloadMap = asRecord(entry.payload);
                if (!payloadMap)
                    continue;
                const parsed = (0, notification_manager_protocol_1.parsePayload)(payloadMap, this.options);
                if (!parsed.payload)
                    continue;
                const ms = typeof entry.scheduled_at_ms === 'number'
                    ? entry.scheduled_at_ms
                    : 0;
                result.push({
                    payload: parsed.payload,
                    scheduledAt: new Date(ms),
                });
            }
            result.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
            return result;
        }
        catch (error) {
            this.emitDeliveryError('pending_list', errorCode(error));
            return [];
        }
    }
    // -------------------------------------------------------------------------
    // Android channels and badges
    // -------------------------------------------------------------------------
    async createNotificationChannel(channel) {
        this.assertConfigured();
        try {
            await this.bridge.createNotificationChannel({
                ...channel,
                importance: (channel.importance ?? 'default'),
            });
            return true;
        }
        catch (error) {
            this.emitDeliveryError('create_channel', errorCode(error));
            return false;
        }
    }
    async deleteNotificationChannel(id) {
        this.assertConfigured();
        try {
            await this.bridge.deleteNotificationChannel(id);
            return true;
        }
        catch (error) {
            this.emitDeliveryError('delete_channel', errorCode(error));
            return false;
        }
    }
    async getNotificationChannels() {
        this.assertConfigured();
        try {
            return await this.bridge.getNotificationChannels();
        }
        catch (error) {
            this.emitDeliveryError('get_channels', errorCode(error));
            return [];
        }
    }
    async setBadgeCount(count) {
        this.assertConfigured();
        try {
            await this.bridge.setBadgeCount(Math.max(0, Math.trunc(count)));
            return true;
        }
        catch (error) {
            this.emitDeliveryError('badge_set', errorCode(error));
            return false;
        }
    }
    async getBadgeCount() {
        this.assertConfigured();
        try {
            return await this.bridge.getBadgeCount();
        }
        catch (error) {
            this.emitDeliveryError('badge_get', errorCode(error));
            return 0;
        }
    }
    // -------------------------------------------------------------------------
    // Navigation adapters
    // -------------------------------------------------------------------------
    addNavigationAdapter(adapter) {
        if (this.disposed)
            return;
        const navigation = this.navigationManager;
        if (navigation) {
            navigation.addAdapter(adapter);
        }
        else if (!this.pendingAdapters.includes(adapter)) {
            this.pendingAdapters.push(adapter);
        }
    }
    removeNavigationAdapter(adapter) {
        const index = this.pendingAdapters.indexOf(adapter);
        if (index >= 0)
            this.pendingAdapters.splice(index, 1);
        this.navigationManager?.removeAdapter(adapter);
    }
    // -------------------------------------------------------------------------
    // Push transport wiring
    // -------------------------------------------------------------------------
    subscribeTransport(transport) {
        try {
            this.cleanups.push(transport.onTokenRefresh((token) => {
                if (!token || token === this.tokenValue)
                    return;
                this.tokenValue = token;
                this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.tokenRefreshed, {
                    attributes: { token_length: token.length },
                });
            }));
        }
        catch (error) {
            this.emitDeliveryError('token', errorCode(error));
        }
        try {
            this.cleanups.push(transport.onMessage((raw) => {
                void this.handleForegroundMessage(raw);
            }));
        }
        catch (error) {
            this.emitDeliveryError('message', errorCode(error));
        }
        try {
            this.cleanups.push(transport.onMessageOpenedApp((raw) => {
                void this.handleRemoteOpen(raw, false);
            }));
        }
        catch (error) {
            this.emitDeliveryError('message_opened', errorCode(error));
        }
    }
    parseRemote(raw) {
        return (0, notification_manager_protocol_1.payloadFromFcm)(raw, this.options);
    }
    async handleForegroundMessage(raw) {
        const result = this.parseRemote(raw);
        const payload = result.payload;
        if (!payload) {
            this.emitDeliveryError('parse', result.errors[0]?.code ?? 'invalid_payload');
            return;
        }
        if ((0, notification_manager_protocol_1.isPayloadExpired)(payload, this.clock())) {
            this.emitDeliveryError('expiry', notification_manager_protocol_1.NotificationManagerErrorCodes.payloadExpired, payload.id);
            return;
        }
        if (this.dedup && this.dedup.checkAndMark(`recv:${payload.id}`))
            return;
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationReceived, {
            notificationId: payload.id,
            attributes: {
                source: 'fcm',
                type: payload.type,
                style: (0, notification_manager_protocol_1.effectiveStyle)(payload),
                priority: payload.priority,
                has_image: payload.image !== undefined,
                action_count: payload.actions.length,
                warning_count: result.warnings.length,
            },
        });
        await this.inbox.addPayload(payload, { source: notification_manager_protocol_1.NotificationManagerInboxSource.fcm });
        const shownInApp = this.inAppController !== null &&
            this.inAppController.requestDisplay(payload);
        if (!shownInApp &&
            this.configValue?.showSystemNotificationInForeground === true) {
            await this.showForegroundSystemNotification(payload);
        }
    }
    async showForegroundSystemNotification(payload) {
        try {
            const result = await this.bridge.showLocalNotification({
                payload: payload,
            });
            if (result.displayed) {
                this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationDisplayed, {
                    notificationId: payload.id,
                    attributes: { source: 'foreground_fallback', style: 'system' },
                });
            }
            else if (result.error) {
                this.emitDeliveryError('show_local', result.error, payload.id);
            }
        }
        catch (error) {
            this.emitDeliveryError('show_local', errorCode(error), payload.id);
        }
    }
    async handleRemoteOpen(raw, coldStart) {
        const result = this.parseRemote(raw);
        const payload = result.payload;
        if (!payload) {
            this.emitDeliveryError('parse', result.errors[0]?.code ?? 'invalid_payload');
            return;
        }
        await this.processClick(payload, { via: 'remote', coldStart });
    }
    async handleNativeEvent(event) {
        switch (event.type) {
            case 'notification_tap': {
                const payloadMap = asRecord(event.payload);
                if (!payloadMap) {
                    this.emitDeliveryError('native_event', 'missing_payload');
                    return;
                }
                const parsed = (0, notification_manager_protocol_1.parsePayload)(payloadMap, this.options);
                const payload = parsed.payload;
                if (!payload) {
                    this.emitDeliveryError('native_event', parsed.errors[0]?.code ?? 'invalid_payload', typeof event.notification_id === 'string'
                        ? event.notification_id
                        : undefined);
                    return;
                }
                const actionId = typeof event.action_id === 'string' && event.action_id.length > 0
                    ? event.action_id
                    : undefined;
                await this.processClick(payload, {
                    actionId,
                    via: event.from_local === true ? 'local' : 'remote',
                    coldStart: event.cold_start === true,
                });
                break;
            }
            case 'notification_dismissed': {
                const id = typeof event.notification_id === 'string'
                    ? event.notification_id
                    : undefined;
                const fromLocal = event.from_local === true;
                if (id && this.wasTappedRecently(id))
                    return;
                this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationDismissed, {
                    notificationId: id,
                    attributes: { source: fromLocal ? 'local' : 'remote' },
                });
                break;
            }
            case 'audio_state': {
                const state = asRecord(event.state);
                if (state && this.audioController) {
                    this.audioController.handleNativeState(state);
                }
                break;
            }
        }
    }
    /** Shared click pipeline for local taps, remote opens and in-app clicks. */
    async processClick(payload, options) {
        const { actionId, via, coldStart } = options;
        if (this.dedup) {
            const key = actionId === undefined
                ? `click:${payload.id}`
                : `click:${payload.id}:${actionId}`;
            if (this.dedup.checkAndMark(key))
                return;
        }
        this.recordTap(payload.id);
        try {
            await this.inbox.addPayload(payload, {
                source: via === 'local' ? notification_manager_protocol_1.NotificationManagerInboxSource.local : notification_manager_protocol_1.NotificationManagerInboxSource.fcm,
            });
            await this.inbox.markRead(payload.id);
        }
        catch {
            // Inbox failures never block click handling.
        }
        if (actionId !== undefined) {
            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationActionClicked, {
                notificationId: payload.id,
                attributes: { source: via, action_id: actionId, cold_start: coldStart },
            });
        }
        else if (coldStart) {
            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationOpened, {
                notificationId: payload.id,
                attributes: { source: via, cold_start: true },
            });
        }
        else {
            this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationClicked, {
                notificationId: payload.id,
                attributes: { source: via, cold_start: false },
            });
        }
        const target = this.navigationTarget(payload, actionId);
        if (target && (target.route || target.deep_link)) {
            void this.navigationManager?.dispatch(target, {
                notificationId: payload.id,
                actionId,
            });
        }
    }
    navigationTarget(payload, actionId) {
        if (actionId !== undefined) {
            for (const action of payload.actions) {
                if (action.id === actionId) {
                    return action.navigation ?? payload.navigation;
                }
            }
        }
        return payload.navigation;
    }
    recordTap(id) {
        const now = this.clock().getTime();
        this.recentTaps.set(id, now);
        if (this.recentTaps.size > 100) {
            for (const [key, at] of this.recentTaps) {
                if (now - at > NotificationManager.TAP_DISMISS_WINDOW_MS)
                    this.recentTaps.delete(key);
            }
        }
    }
    wasTappedRecently(id) {
        const at = this.recentTaps.get(id);
        if (at === undefined)
            return false;
        if (this.clock().getTime() - at <= NotificationManager.TAP_DISMISS_WINDOW_MS) {
            return true;
        }
        this.recentTaps.delete(id);
        return false;
    }
    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    assertConfigured() {
        if (!this.configValue) {
            throw new Error('NotificationManager is not configured. Call await notificationManager.configure(...) first.');
        }
    }
    require(value, name) {
        if (value === null) {
            throw new Error(`NotificationManager.${name} is not available before configure() is called.`);
        }
        return value;
    }
    validatePayload(payload) {
        let result;
        try {
            result = (0, notification_manager_protocol_1.parsePayload)(payload.toJSON
                ? payload.toJSON()
                : payload, this.options);
        }
        catch {
            return 'invalid_payload';
        }
        if (result.payload)
            return null;
        return result.errors[0]?.code ?? 'invalid_payload';
    }
    emitDeliveryError(stage, code, notificationId) {
        this.bus.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.notificationDeliveryError, {
            notificationId,
            attributes: { stage, error_code: code },
        });
    }
    /** Releases subscriptions, controllers and resources. */
    async dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        for (const cleanup of this.cleanups.splice(0)) {
            try {
                cleanup();
            }
            catch {
                // Ignore teardown failures.
            }
        }
        try {
            await this.transportInstance?.dispose();
        }
        catch {
            // Ignore transport teardown failures.
        }
        this.fiamController.detach();
        this.fiamBackend = null;
        this.inAppController?.dispose();
        this.audioController?.dispose();
        this.navigationManager?.dispose();
        this.inboxManager?.dispose();
        this.bus.dispose();
    }
}
exports.NotificationManager = NotificationManager;
NotificationManager.sharedInstance = null;
NotificationManager.TAP_DISMISS_WINDOW_MS = 5000;
