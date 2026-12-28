"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationManagerDeduplicator = void 0;
/**
 * Time-window deduplicator for notification ids and click keys. Mirrors the
 * Dart `NotificationManagerDeduplicator` (window of 5 minutes by default; a window <= 0
 * disables deduplication).
 */
class NotificationManagerDeduplicator {
    constructor(windowMs, now = () => Date.now()) {
        this.windowMs = windowMs;
        this.seen = new Map();
        this.now = now;
    }
    /**
     * Returns true when [key] was already seen inside the dedup window.
     * Otherwise records it and returns false.
     */
    checkAndMark(key) {
        if (this.windowMs <= 0)
            return false;
        const now = this.now();
        this.prune(now);
        const previous = this.seen.get(key);
        if (previous !== undefined && now - previous < this.windowMs) {
            return true;
        }
        this.seen.set(key, now);
        return false;
    }
    has(key) {
        if (this.windowMs <= 0)
            return false;
        const previous = this.seen.get(key);
        if (previous === undefined)
            return false;
        return this.now() - previous < this.windowMs;
    }
    clear() {
        this.seen.clear();
    }
    prune(now) {
        if (this.seen.size < 64)
            return;
        const cutoff = now - this.windowMs;
        for (const [key, timestamp] of this.seen) {
            if (timestamp <= cutoff)
                this.seen.delete(key);
        }
    }
}
exports.NotificationManagerDeduplicator = NotificationManagerDeduplicator;
