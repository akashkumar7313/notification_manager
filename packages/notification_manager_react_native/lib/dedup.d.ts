/**
 * Time-window deduplicator for notification ids and click keys. Mirrors the
 * Dart `NotificationManagerDeduplicator` (window of 5 minutes by default; a window <= 0
 * disables deduplication).
 */
export declare class NotificationManagerDeduplicator {
    private readonly windowMs;
    private readonly seen;
    private readonly now;
    constructor(windowMs: number, now?: () => number);
    /**
     * Returns true when [key] was already seen inside the dedup window.
     * Otherwise records it and returns false.
     */
    checkAndMark(key: string): boolean;
    has(key: string): boolean;
    clear(): void;
    private prune;
}
