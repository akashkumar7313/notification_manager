"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerInAppController = void 0;
exports.normalizeNotificationManagerInAppStyle = normalizeNotificationManagerInAppStyle;
const notification_manager_protocol_1 = require("notification-manager-protocol");
const config_1 = require("./config");
function normalizeNotificationManagerInAppStyle(style) {
    if (!style)
        return 'card';
    if (style === 'none')
        return 'none';
    return notification_manager_protocol_1.NotificationManagerStyles.all.includes(style) ? style : 'card';
}
/**
 * Queue + state machine for the custom in-app UI. React hosts subscribe via
 * `subscribe`/`getSnapshot` (compatible with useSyncExternalStore).
 */
class NotificationManagerInAppController {
    constructor(options) {
        this.pending = [];
        this.current = null;
        this.entryCounter = 0;
        this.timer = null;
        this.remainingMillis = 0;
        this.timerStartedAt = 0;
        this.appResumed = true;
        this.hostCount = 0;
        this.disposed = false;
        this.version = 0;
        this.snapshot = {
            current: null,
            pendingCount: 0,
            version: 0,
            hostAttached: false,
        };
        this.listeners = new Set();
        this.subscribe = (listener) => {
            this.listeners.add(listener);
            return () => {
                this.listeners.delete(listener);
            };
        };
        this.getSnapshot = () => this.snapshot;
        this.config = (0, config_1.resolveInAppConfig)(options.config);
        this.events = options.events;
        this.clock = options.clock ?? (() => Date.now());
    }
    get resolvedConfig() {
        return this.config;
    }
    get currentMessage() {
        return this.current;
    }
    get pendingMessages() {
        return [...this.pending];
    }
    get pendingCount() {
        return this.pending.length;
    }
    get isShowing() {
        return this.current !== null;
    }
    get hostAttached() {
        return this.hostCount > 0;
    }
    get appIsResumed() {
        return this.appResumed;
    }
    /** Remaining auto-dismiss time for the current message, if timed. */
    get remainingMs() {
        if (!this.current || this.current.durationMs <= 0)
            return null;
        if (this.timer === null)
            return this.remainingMillis;
        return Math.max(0, this.remainingMillis - (this.clock() - this.timerStartedAt));
    }
    emitChange() {
        this.version += 1;
        this.snapshot = {
            current: this.current,
            pendingCount: this.pending.length,
            version: this.version,
            hostAttached: this.hostCount > 0,
        };
        for (const listener of [...this.listeners]) {
            try {
                listener();
            }
            catch {
                // Ignore consumer errors.
            }
        }
    }
    isEligible(payload) {
        if (!this.config.enabled)
            return false;
        if (payload.in_app?.enabled === false)
            return false;
        return normalizeNotificationManagerInAppStyle(payload.style) !== 'none';
    }
    /**
     * Queues a notification for custom in-app display. Returns false when the
     * message is not eligible (disabled, style none, invalid payload).
     */
    requestDisplay(payload) {
        if (this.disposed)
            return false;
        if (!payload || !payload.id)
            return false;
        if (!this.isEligible(payload))
            return false;
        const style = normalizeNotificationManagerInAppStyle(payload.style);
        const position = payload.in_app?.position ?? this.config.defaultPosition;
        const durationMs = payload.in_app?.duration_ms !== undefined
            ? Math.max(0, payload.in_app.duration_ms)
            : this.config.defaultDurationMs;
        const dismissible = payload.in_app?.dismissible ?? this.config.defaultDismissible;
        const message = {
            entryId: ++this.entryCounter,
            payload,
            style,
            position,
            durationMs,
            dismissible,
            enqueuedAt: this.clock(),
            isModal: style === 'promo' || style === 'image' || style === 'fullscreen',
        };
        this.pending.push(message);
        while (this.pending.length > this.config.maxQueue) {
            const dropped = this.pending.shift();
            this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageDisplayError, {
                notificationId: dropped.payload.id,
                attributes: { code: 'queue_overflow', style: dropped.style },
            });
        }
        this.maybeAdvance();
        this.emitChange();
        return true;
    }
    attachHost() {
        this.hostCount += 1;
        if (this.hostCount === 1) {
            this.maybeAdvance();
            this.emitChange();
        }
    }
    detachHost() {
        if (this.hostCount === 0)
            return;
        this.hostCount -= 1;
        if (this.hostCount === 0) {
            this.pauseTimer();
            this.emitChange();
        }
    }
    setAppResumed(resumed) {
        if (this.appResumed === resumed)
            return;
        this.appResumed = resumed;
        if (!resumed) {
            if (this.config.pauseWhenBackgrounded)
                this.pauseTimer();
        }
        else if (this.current) {
            this.resumeTimer();
            this.maybeAdvance();
        }
        else {
            this.maybeAdvance();
        }
        this.emitChange();
    }
    tap(entryId) {
        const message = this.guardedCurrent(entryId);
        if (!message)
            return;
        this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageClicked, {
            notificationId: message.payload.id,
            attributes: {
                style: message.style,
                action: 'tap',
                auto_dismiss: this.timer !== null,
            },
        });
        this.onTap?.(message.payload);
        this.finish(message, 'tap');
    }
    selectAction(actionId, entryId) {
        const message = this.guardedCurrent(entryId);
        if (!message)
            return;
        const action = message.payload.actions.find((candidate) => candidate.id === actionId);
        if (!action) {
            this.emitDisplayError(message, 'unknown_action');
            return;
        }
        this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageClicked, {
            notificationId: message.payload.id,
            attributes: {
                style: message.style,
                action: 'action',
                action_id: actionId,
            },
        });
        this.onAction?.(message.payload, action);
        this.finish(message, 'action');
    }
    dismiss(entryId, reason = 'user') {
        const message = this.guardedCurrent(entryId);
        if (!message)
            return;
        if (reason === 'user' && !message.dismissible)
            return;
        this.finish(message, reason);
    }
    clear(reason = 'programmatic') {
        const message = this.guardedCurrent();
        this.pending.length = 0;
        if (message) {
            this.finish(message, reason);
        }
        else {
            this.emitChange();
        }
    }
    guardedCurrent(entryId) {
        const message = this.current;
        if (!message)
            return null;
        if (entryId !== undefined && message.entryId !== entryId)
            return null;
        return message;
    }
    finish(message, reason) {
        if (this.current !== message)
            return;
        this.cancelTimer();
        this.current = null;
        this.emitChange();
        this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageDismissed, {
            notificationId: message.payload.id,
            attributes: { style: message.style, reason },
        });
        this.onDismiss?.(message.payload, reason);
        this.maybeAdvance();
        this.emitChange();
    }
    maybeAdvance() {
        if (this.disposed || this.current || this.pending.length === 0)
            return;
        if (this.hostCount === 0)
            return;
        if (this.config.pauseWhenBackgrounded && !this.appResumed)
            return;
        const next = this.pending.shift();
        this.current = next;
        this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageImpression, {
            notificationId: next.payload.id,
            attributes: {
                style: next.style,
                position: next.position,
                has_image: Boolean(next.payload.image),
                action_count: next.payload.actions.length,
                queued_ms: Math.max(0, this.clock() - next.enqueuedAt),
            },
        });
        if (next.durationMs > 0) {
            this.remainingMillis = next.durationMs;
            this.startTimer();
        }
        else {
            this.remainingMillis = 0;
        }
        this.emitChange();
    }
    startTimer() {
        this.cancelTimer();
        if (!this.current || this.current.durationMs <= 0)
            return;
        if (!this.appResumed)
            return;
        this.timerStartedAt = this.clock();
        const expected = this.current.entryId;
        this.timer = setTimeout(() => {
            this.timer = null;
            const message = this.current;
            if (!message || message.entryId !== expected)
                return;
            this.remainingMillis = 0;
            this.finish(message, 'timeout');
        }, this.remainingMillis);
    }
    pauseTimer() {
        if (this.timer !== null) {
            const elapsed = this.clock() - this.timerStartedAt;
            this.remainingMillis = Math.max(0, this.remainingMillis - elapsed);
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
    resumeTimer() {
        if (this.current && this.current.durationMs > 0 && this.timer === null) {
            this.startTimer();
        }
    }
    cancelTimer() {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
    emitDisplayError(message, code) {
        this.events.emitNamed(notification_manager_protocol_1.NotificationManagerEventNames.inAppMessageDisplayError, {
            notificationId: message.payload.id,
            attributes: { code, style: message.style },
        });
    }
    dispose() {
        this.disposed = true;
        this.cancelTimer();
        this.pending.length = 0;
        this.current = null;
        this.listeners.clear();
    }
}
exports.NotificationManagerInAppController = NotificationManagerInAppController;
