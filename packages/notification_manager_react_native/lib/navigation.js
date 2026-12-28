"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerReactNavigationAdapter = exports.NotificationManagerNavigationManager = void 0;
exports.isEmptyTarget = isEmptyTarget;
exports.schemeOf = schemeOf;
exports.parseNotificationManagerDeepLink = parseNotificationManagerDeepLink;
const notification_manager_protocol_1 = require("notification-manager-protocol");
function isEmptyTarget(target) {
    return !target.route && !target.deep_link;
}
function schemeOf(link) {
    const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(link.trim());
    return match ? match[1].toLowerCase() : '';
}
function targetAttributes(target) {
    const hasRoute = Boolean(target.route);
    const hasLink = Boolean(target.deep_link);
    const attributes = {
        target_type: hasRoute && hasLink
            ? 'route_and_deep_link'
            : hasRoute
                ? 'route'
                : hasLink
                    ? 'deep_link'
                    : 'empty',
    };
    if (target.route)
        attributes.route = target.route;
    if (target.deep_link)
        attributes.deep_link_scheme = schemeOf(target.deep_link);
    return attributes;
}
/**
 * Navigation engine with readiness queue, ordered adapter dispatch, fallback
 * route and failure events. All adapter exceptions are swallowed.
 */
class NotificationManagerNavigationManager {
    constructor(options) {
        this.options = options;
        this.adapters = [];
        this.pending = [];
        this.readinessSubs = new Map();
        this.draining = false;
        this.disposed = false;
    }
    get adapterList() {
        return [...this.adapters];
    }
    get pendingCount() {
        return this.pending.length;
    }
    addAdapter(adapter) {
        if (this.disposed)
            return;
        if (this.adapters.includes(adapter))
            return;
        this.adapters.push(adapter);
        if (adapter.onReadinessChanged) {
            try {
                const unsubscribe = adapter.onReadinessChanged((ready) => {
                    if (ready && !this.disposed) {
                        void this.drain();
                    }
                });
                this.readinessSubs.set(adapter, unsubscribe);
            }
            catch {
                // An adapter with a broken readiness stream is simply never notified.
            }
        }
        if (this.pending.length > 0)
            void this.drain();
    }
    removeAdapter(adapter) {
        const index = this.adapters.indexOf(adapter);
        if (index >= 0)
            this.adapters.splice(index, 1);
        const sub = this.readinessSubs.get(adapter);
        if (sub) {
            try {
                sub();
            }
            catch {
                // Ignore.
            }
            this.readinessSubs.delete(adapter);
        }
    }
    /**
     * Dispatches a navigation target. Targets whose adapters are not ready are
     * queued (FIFO, bounded by maxPending) and flushed when readiness is
     * signalled. Never throws.
     */
    async dispatch(target, options = {}) {
        if (this.disposed)
            return;
        const normalized = {
            params: { ...(target.params ?? {}) },
        };
        if (target.route)
            normalized.route = target.route;
        if (target.deep_link)
            normalized.deep_link = target.deep_link;
        if (isEmptyTarget(normalized)) {
            this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.navigationFailed, {
                notificationId: options.notificationId,
                attributes: {
                    ...targetAttributes(normalized),
                    reason: 'empty_target',
                    ...(options.actionId ? { action_id: options.actionId } : {}),
                },
            });
            return;
        }
        if (this.adapters.length === 0) {
            this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.navigationFailed, {
                notificationId: options.notificationId,
                attributes: {
                    ...targetAttributes(normalized),
                    reason: 'no_adapter',
                    ...(options.actionId ? { action_id: options.actionId } : {}),
                },
            });
            return;
        }
        const entry = {
            target: normalized,
            enqueuedAt: this.options.clock(),
            queuedEventEmitted: false,
        };
        if (options.notificationId !== undefined)
            entry.notificationId = options.notificationId;
        if (options.actionId !== undefined)
            entry.actionId = options.actionId;
        this.pending.push(entry);
        const maxPending = Math.max(1, this.options.config.maxPending ?? 10);
        while (this.pending.length > maxPending)
            this.pending.shift();
        await this.drain();
        if (!this.disposed && !entry.queuedEventEmitted && this.pending.includes(entry)) {
            entry.queuedEventEmitted = true;
            this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.navigationQueued, {
                notificationId: entry.notificationId,
                attributes: {
                    ...targetAttributes(entry.target),
                    waiting: this.pending.length,
                    ...(entry.actionId ? { action_id: entry.actionId } : {}),
                },
            });
        }
    }
    async drain() {
        if (this.disposed || this.draining)
            return;
        this.draining = true;
        try {
            while (!this.disposed && this.pending.length > 0) {
                if (!(await this.anyReady()))
                    break;
                if (this.disposed || this.pending.length === 0)
                    break;
                const entry = this.pending.shift();
                await this.attempt(entry);
            }
        }
        finally {
            this.draining = false;
        }
    }
    async anyReady() {
        for (const adapter of [...this.adapters]) {
            if (await this.isReady(adapter))
                return true;
        }
        return false;
    }
    async isReady(adapter) {
        try {
            return Boolean(await adapter.isReady());
        }
        catch {
            return false;
        }
    }
    async attempt(entry) {
        const target = entry.target;
        let lastError;
        for (const adapter of [...this.adapters]) {
            if (!(await this.isReady(adapter)))
                continue;
            try {
                if (await adapter.navigate(target)) {
                    this.emitCompleted(entry, adapter.name, false);
                    return;
                }
            }
            catch (error) {
                lastError = error;
            }
        }
        const fallbackRoute = this.options.config.fallbackRoute;
        if (fallbackRoute &&
            (0, notification_manager_protocol_1.isSafeRoute)(fallbackRoute) &&
            fallbackRoute !== target.route) {
            const fallback = {
                route: fallbackRoute,
                params: {
                    ...(this.options.config.fallbackParams ?? {}),
                    ...(target.params ?? {}),
                },
            };
            for (const adapter of [...this.adapters]) {
                if (!(await this.isReady(adapter)))
                    continue;
                try {
                    if (await adapter.navigate(fallback)) {
                        this.emitCompleted(entry, adapter.name, true);
                        return;
                    }
                }
                catch (error) {
                    lastError = error;
                }
            }
        }
        const reason = this.adapters.length === 0
            ? 'no_adapter'
            : lastError !== undefined
                ? 'error'
                : 'not_handled';
        this.emitFailed(entry, reason, lastError);
    }
    emitCompleted(entry, adapterName, fallback) {
        if (this.disposed)
            return;
        this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.navigationCompleted, {
            notificationId: entry.notificationId,
            attributes: {
                ...targetAttributes(entry.target),
                adapter: adapterName,
                fallback,
                queued_ms: Math.max(0, this.options.clock() - entry.enqueuedAt),
                ...(entry.actionId ? { action_id: entry.actionId } : {}),
            },
        });
    }
    emitFailed(entry, reason, lastError) {
        if (this.disposed)
            return;
        const attributes = {
            ...targetAttributes(entry.target),
            reason,
            queued_ms: Math.max(0, this.options.clock() - entry.enqueuedAt),
            ...(entry.actionId ? { action_id: entry.actionId } : {}),
        };
        if (lastError !== undefined) {
            attributes.error_type =
                lastError instanceof Error ? lastError.name : typeof lastError;
        }
        this.options.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.navigationFailed, {
            notificationId: entry.notificationId,
            attributes,
        });
    }
    dispose() {
        this.disposed = true;
        for (const unsubscribe of this.readinessSubs.values()) {
            try {
                unsubscribe();
            }
            catch {
                // Ignore.
            }
        }
        this.readinessSubs.clear();
        this.pending.length = 0;
    }
}
exports.NotificationManagerNavigationManager = NotificationManagerNavigationManager;
function parseNotificationManagerDeepLink(link) {
    const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/.exec(link.trim());
    if (!match)
        return null;
    const scheme = match[1].toLowerCase();
    const host = decodeURIComponentSafe(match[2] ?? '');
    let path = match[3] ?? '';
    const query = {};
    for (const pair of (match[4] ?? '').split('&')) {
        if (!pair)
            continue;
        const index = pair.indexOf('=');
        const key = index >= 0 ? pair.slice(0, index) : pair;
        const value = index >= 0 ? pair.slice(index + 1) : '';
        query[decodeURIComponentSafe(key)] = decodeURIComponentSafe(value);
    }
    if (path && !path.startsWith('/'))
        path = `/${path}`;
    return { scheme, host, path, query };
}
function decodeURIComponentSafe(value) {
    try {
        return decodeURIComponent(value.replace(/\+/g, ' '));
    }
    catch {
        return value;
    }
}
/**
 * Navigation adapter for React Navigation 6/7.
 *
 * * `target.route` is navigated to directly (leading slash stripped).
 * * Deep links are mapped with `deepLinkResolver`, or by default: path becomes
 *   the route name (`/orders/1` -> `orders/1`; custom-scheme host is prefixed)
 *   and query parameters are merged with `target.params`.
 * * Readiness comes from `navigationRef.isReady()` and `markReady()`, which
 *   should be wired to NavigationContainer's `onReady`.
 */
class NotificationManagerReactNavigationAdapter {
    constructor(navigationRef, options = {}) {
        this.navigationRef = navigationRef;
        this.readinessListeners = new Set();
        this.ready = false;
        this.name = options.name ?? 'react_navigation';
        this.deepLinkResolver = options.deepLinkResolver;
    }
    markReady() {
        if (this.ready)
            return;
        this.ready = true;
        for (const listener of [...this.readinessListeners]) {
            try {
                listener(true);
            }
            catch {
                // Ignore listener errors.
            }
        }
    }
    isReady() {
        try {
            return this.ready || this.navigationRef.isReady();
        }
        catch {
            return this.ready;
        }
    }
    onReadinessChanged(listener) {
        this.readinessListeners.add(listener);
        return () => {
            this.readinessListeners.delete(listener);
        };
    }
    resolve(target) {
        if (target.route) {
            return {
                name: target.route.replace(/^\/+/, ''),
                params: { ...(target.params ?? {}) },
            };
        }
        if (!target.deep_link)
            return null;
        const parsed = parseNotificationManagerDeepLink(target.deep_link);
        if (!parsed)
            return null;
        if (this.deepLinkResolver) {
            const resolved = this.deepLinkResolver(parsed, target);
            if (!resolved)
                return null;
            return {
                name: resolved.name,
                params: { ...target.params, ...(resolved.params ?? {}) },
            };
        }
        let path = parsed.path;
        if (parsed.scheme !== 'http' && parsed.scheme !== 'https' && parsed.host) {
            path = `/${parsed.host}${path}`;
        }
        if (!path || path === '/')
            path = '/home';
        const name = path.replace(/^\/+/, '');
        return {
            name,
            params: { ...parsed.query, ...(target.params ?? {}) },
        };
    }
    async navigate(target) {
        if (!this.isReady())
            return false;
        const resolved = this.resolve(target);
        if (!resolved)
            return false;
        try {
            this.navigationRef.navigate(resolved.name, Object.keys(resolved.params).length > 0 ? resolved.params : undefined);
            return true;
        }
        catch {
            return false;
        }
    }
}
exports.NotificationManagerReactNavigationAdapter = NotificationManagerReactNavigationAdapter;
