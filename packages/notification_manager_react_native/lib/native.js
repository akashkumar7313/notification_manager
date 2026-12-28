"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InMemoryNativeBridge = exports.ReactNativeNativeBridge = exports.NotificationManagerNativeError = exports.NOTIFICATION_MANAGER_METHOD_CHANNEL = void 0;
const react_native_1 = require("react-native");
exports.NOTIFICATION_MANAGER_METHOD_CHANNEL = 'NotificationManagerNative';
/** Error thrown when the native engine reports a failure. */
class NotificationManagerNativeError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'NotificationManagerNativeError';
    }
}
exports.NotificationManagerNativeError = NotificationManagerNativeError;
const VALID_PERMISSION_STATUSES = [
    'granted',
    'denied',
    'not_determined',
    'provisional',
];
function normalizePermissionStatus(value) {
    return VALID_PERMISSION_STATUSES.includes(value)
        ? value
        : 'denied';
}
function asRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : null;
}
function normalizeAudioState(value) {
    const map = asRecord(value) ?? {};
    const status = typeof map.status === 'string' ? map.status : 'idle';
    const allowed = [
        'idle',
        'loading',
        'playing',
        'paused',
        'stopped',
        'completed',
        'error',
    ];
    const position = typeof map.position_ms === 'number' ? map.position_ms : 0;
    const duration = typeof map.duration_ms === 'number' ? map.duration_ms : 0;
    const state = {
        status: (allowed.includes(status) ? status : 'idle'),
        positionMs: Math.max(0, position),
        durationMs: Math.max(0, duration),
    };
    if (typeof map.audio_id === 'string')
        state.audioId = map.audio_id;
    if (typeof map.url === 'string')
        state.url = map.url;
    if (typeof map.title === 'string')
        state.title = map.title;
    if (typeof map.artist === 'string')
        state.artist = map.artist;
    if (typeof map.artwork_url === 'string')
        state.artworkUrl = map.artwork_url;
    if (typeof map.error_code === 'string')
        state.errorCode = map.error_code;
    if (typeof map.error_message === 'string')
        state.errorMessage = map.error_message;
    return state;
}
function parseNativeError(error) {
    const record = asRecord(error) ?? {};
    const code = typeof record.code === 'string' ? record.code : 'native_error';
    const message = typeof record.message === 'string' ? record.message : String(error);
    throw new NotificationManagerNativeError(code, message);
}
/**
 * Default bridge backed by NativeModules.NotificationManagerNative. When the native module
 * is missing (Expo Go, unit tests without mocks, web) every call rejects with
 * NotificationManagerNativeError('native_module_unavailable'); the SDK catches native
 * errors and emits `notification_delivery_error` instead of crashing.
 */
class ReactNativeNativeBridge {
    constructor(nativeModule) {
        if (nativeModule !== undefined) {
            this.module = nativeModule;
        }
        else {
            this.module =
                react_native_1.NativeModules.NotificationManagerNative ?? null;
        }
        this.emitter = this.module
            ? new react_native_1.NativeEventEmitter(this.module)
            : null;
    }
    requireModule() {
        if (!this.module) {
            throw new NotificationManagerNativeError('native_module_unavailable', `NotificationManagerNative native module is not linked on ${react_native_1.Platform.OS}`);
        }
        return this.module;
    }
    async call(fn) {
        try {
            return await fn(this.requireModule());
        }
        catch (error) {
            if (error instanceof NotificationManagerNativeError)
                throw error;
            return parseNativeError(error);
        }
    }
    initialize(config) {
        return this.call((m) => m.initialize(config));
    }
    requestPermission() {
        return this.call(async (m) => normalizePermissionStatus(await m.requestPermission()));
    }
    getPermissionStatus() {
        return this.call(async (m) => normalizePermissionStatus(await m.getPermissionStatus()));
    }
    openNotificationSettings() {
        return this.call((m) => m.openNotificationSettings());
    }
    showLocalNotification(request) {
        return this.call(async (m) => {
            const raw = (await m.showLocalNotification(request)) ?? {};
            const result = {
                displayed: raw.displayed === true,
                deduped: raw.deduped === true,
            };
            if (typeof raw.notification_id === 'string') {
                result.notificationId = raw.notification_id;
            }
            if (typeof raw.error === 'string')
                result.error = raw.error;
            return result;
        });
    }
    scheduleLocalNotification(request) {
        return this.call((m) => m.scheduleLocalNotification(request));
    }
    cancelLocalNotification(id) {
        return this.call((m) => m.cancelLocalNotification(id));
    }
    cancelAllLocalNotifications() {
        return this.call((m) => m.cancelAllLocalNotifications());
    }
    getPendingLocalNotifications() {
        return this.call(async (m) => {
            const raw = await m.getPendingLocalNotifications();
            return Array.isArray(raw) ? raw : [];
        });
    }
    createNotificationChannel(channel) {
        return this.call((m) => m.createNotificationChannel({
            ...channel,
            importance: channel.importance ?? 'default',
        }));
    }
    deleteNotificationChannel(id) {
        return this.call((m) => m.deleteNotificationChannel(id));
    }
    getNotificationChannels() {
        return this.call(async (m) => {
            const raw = await m.getNotificationChannels();
            return Array.isArray(raw)
                ? raw.filter(asRecord)
                : [];
        });
    }
    setBadgeCount(count) {
        return this.call((m) => m.setBadgeCount(Math.max(0, Math.trunc(count))));
    }
    getBadgeCount() {
        return this.call(async (m) => {
            const count = await m.getBadgeCount();
            return typeof count === 'number' ? Math.max(0, count) : 0;
        });
    }
    getInitialNotification() {
        return this.call(async (m) => asRecord(await m.getInitialNotification()));
    }
    audioPlay(request) {
        return this.call(async (m) => normalizeAudioState(await m.audioPlay(request)));
    }
    audioPause() {
        return this.call(async (m) => normalizeAudioState(await m.audioPause()));
    }
    audioResume() {
        return this.call(async (m) => normalizeAudioState(await m.audioResume()));
    }
    audioStop() {
        return this.call(async (m) => normalizeAudioState(await m.audioStop()));
    }
    audioSeek(positionMs) {
        return this.call(async (m) => normalizeAudioState(await m.audioSeek(Math.max(0, Math.trunc(positionMs)))));
    }
    audioGetState() {
        return this.call(async (m) => normalizeAudioState(await m.audioGetState()));
    }
    addListener(listener) {
        if (!this.emitter)
            return () => { };
        const subscription = this.emitter.addListener('NotificationManagerEvent', (raw) => {
            const event = asRecord(raw);
            if (!event || typeof event.type !== 'string')
                return;
            listener(event);
        });
        return () => subscription.remove();
    }
}
exports.ReactNativeNativeBridge = ReactNativeNativeBridge;
/** In-memory bridge for tests and demo fallback on unsupported platforms. */
class InMemoryNativeBridge {
    constructor() {
        this.config = {};
        this.calls = [];
        this.eventListeners = new Set();
        this.initialNotification = null;
        this.permission = 'granted';
        this.displayed = new Map();
        this.channels = new Map();
        this.badge = 0;
        this.audioState = { status: 'idle', positionMs: 0, durationMs: 0 };
        this.recorded = new Set();
    }
    record(method, args) {
        this.calls.push({ method, args });
    }
    async initialize(config) {
        this.record('initialize', [config]);
        this.config = config;
    }
    async requestPermission() {
        this.record('requestPermission', []);
        return this.permission;
    }
    async getPermissionStatus() {
        this.record('getPermissionStatus', []);
        return this.permission;
    }
    async openNotificationSettings() {
        this.record('openNotificationSettings', []);
    }
    async display(payload) {
        if (this.permission !== 'granted' && this.permission !== 'provisional') {
            return { displayed: false, deduped: false, error: 'permission_denied' };
        }
        const id = typeof payload.id === 'string' ? payload.id : '';
        const windowMs = typeof this.config.dedupWindowMs === 'number'
            ? this.config.dedupWindowMs
            : 300000;
        if (windowMs > 0 && id && this.recorded.has(id)) {
            return { displayed: false, deduped: true };
        }
        if (id)
            this.recorded.add(id);
        this.displayed.set(id, {
            payload,
            at: Date.now(),
        });
        return { displayed: true, deduped: false, notificationId: id };
    }
    async showLocalNotification(request) {
        this.record('showLocalNotification', [request]);
        return this.display((asRecord(request.payload) ?? {}));
    }
    async scheduleLocalNotification(request) {
        this.record('scheduleLocalNotification', [request]);
        const payload = (asRecord(request.payload) ?? {});
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (id) {
            this.displayed.set(id, {
                payload,
                at: typeof request.scheduled_at_ms === 'number' ? request.scheduled_at_ms : 0,
                scheduled: true,
            });
        }
    }
    async cancelLocalNotification(id) {
        this.record('cancelLocalNotification', [id]);
        this.displayed.delete(id);
    }
    async cancelAllLocalNotifications() {
        this.record('cancelAllLocalNotifications', []);
        this.displayed.clear();
    }
    async getPendingLocalNotifications() {
        this.record('getPendingLocalNotifications', []);
        return [...this.displayed.values()]
            .filter((entry) => entry.scheduled)
            .map((entry) => ({
            payload: entry.payload,
            scheduled_at_ms: entry.at,
        }));
    }
    async createNotificationChannel(channel) {
        this.record('createNotificationChannel', [channel]);
        this.channels.set(channel.id, channel);
    }
    async deleteNotificationChannel(id) {
        this.record('deleteNotificationChannel', [id]);
        this.channels.delete(id);
    }
    async getNotificationChannels() {
        this.record('getNotificationChannels', []);
        return [...this.channels.values()];
    }
    async setBadgeCount(count) {
        this.record('setBadgeCount', [count]);
        this.badge = count;
    }
    async getBadgeCount() {
        this.record('getBadgeCount', []);
        return this.badge;
    }
    async getInitialNotification() {
        this.record('getInitialNotification', []);
        const value = this.initialNotification;
        this.initialNotification = null;
        return value;
    }
    async audioPlay(request) {
        this.record('audioPlay', [request]);
        this.audioState = {
            status: 'loading',
            audioId: request.id,
            url: request.url,
            title: request.title,
            artist: request.artist,
            artworkUrl: request.artwork_url,
            positionMs: 0,
            durationMs: 0,
        };
        return this.audioState;
    }
    async audioPause() {
        this.record('audioPause', []);
        if (this.audioState.status === 'playing' || this.audioState.status === 'loading') {
            this.audioState = { ...this.audioState, status: 'paused' };
        }
        return this.audioState;
    }
    async audioResume() {
        this.record('audioResume', []);
        if (this.audioState.status === 'paused') {
            this.audioState = { ...this.audioState, status: 'playing' };
        }
        return this.audioState;
    }
    async audioStop() {
        this.record('audioStop', []);
        this.audioState = { ...this.audioState, status: 'stopped', positionMs: 0 };
        return this.audioState;
    }
    async audioSeek(positionMs) {
        this.record('audioSeek', [positionMs]);
        this.audioState = { ...this.audioState, positionMs };
        return this.audioState;
    }
    async audioGetState() {
        this.record('audioGetState', []);
        return this.audioState;
    }
    addListener(listener) {
        this.eventListeners.add(listener);
        return () => this.eventListeners.delete(listener);
    }
    emitEvent(event) {
        for (const listener of [...this.eventListeners])
            listener(event);
    }
}
exports.InMemoryNativeBridge = InMemoryNativeBridge;
