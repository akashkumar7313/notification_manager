"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerEventBus = void 0;
const notification_manager_protocol_1 = require("notification-manager-protocol");
/**
 * Central event bus. Mirrors Flutter's NotificationManagerEventBus: listeners are invoked
 * synchronously in subscription order inside try/catch, and recent events are
 * kept in a bounded ring buffer for diagnostics.
 */
class NotificationManagerEventBus {
    constructor(options = {}) {
        this.options = options;
        this.listeners = new Set();
        this.history = [];
        this.disposed = false;
    }
    get historySize() {
        return Math.max(1, this.options.historySize ?? 50);
    }
    /** Most recent events, oldest first. */
    get recent() {
        return [...this.history];
    }
    get size() {
        return this.listeners.size;
    }
    on(listener) {
        if (this.disposed)
            return () => { };
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
    /** Alias of [on] for parity with common event-emitter APIs. */
    addListener(listener) {
        return this.on(listener);
    }
    emit(event) {
        if (this.disposed)
            return;
        this.history.push(event);
        while (this.history.length > this.historySize)
            this.history.shift();
        for (const listener of [...this.listeners]) {
            try {
                listener(event);
            }
            catch {
                // A faulty consumer listener must never break notification handling.
            }
        }
        try {
            this.options.onEvent?.(event);
        }
        catch {
            // Swallow consumer callback failures.
        }
    }
    emitNamed(name, options = {}) {
        const sanitized = {};
        for (const [key, value] of Object.entries(options.attributes ?? {})) {
            if (value === null || value === undefined)
                continue;
            if (typeof value === 'string' ||
                typeof value === 'number' ||
                typeof value === 'boolean') {
                sanitized[key] = value;
            }
            else {
                sanitized[key] = String(value);
            }
        }
        const input = {
            name,
            attributes: sanitized,
            source: options.source ?? 'sdk',
            timestamp: options.timestamp ?? this.options.now?.() ?? new Date(),
        };
        if (options.notificationId !== undefined) {
            input.notificationId = options.notificationId;
        }
        const event = (0, notification_manager_protocol_1.createEvent)(input);
        this.emit(event);
        return event;
    }
    dispose() {
        this.disposed = true;
        this.listeners.clear();
    }
}
exports.NotificationManagerEventBus = NotificationManagerEventBus;
