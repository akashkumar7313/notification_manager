import { type NotifyNavigation } from 'notification-manager-protocol';
import type { NotificationManagerEventBus } from './events';
import type { NotificationManagerNavigationConfig } from './types';
/**
 * Contract for navigation integrations (React Navigation, custom routers,
 * deep-link handlers). Adapters are tried in registration order; the first
 * adapter whose navigate() resolves to true handles the target.
 */
export interface NotificationManagerNavigationAdapter {
    /** Short name used in navigation events. */
    readonly name: string;
    /** Whether the adapter can navigate right now. May be async. */
    isReady(): boolean | Promise<boolean>;
    /**
     * Optional readiness notifier. Call the listener with true when the adapter
     * becomes ready so queued targets are flushed.
     */
    onReadinessChanged?(listener: (ready: boolean) => void): () => void;
    /**
     * Attempts navigation. Return false (or throw) when the target cannot be
     * handled; NotificationManager never lets adapter errors escape.
     */
    navigate(target: NotifyNavigation): boolean | Promise<boolean>;
}
export declare function isEmptyTarget(target: NotifyNavigation): boolean;
export declare function schemeOf(link: string): string;
/**
 * Navigation engine with readiness queue, ordered adapter dispatch, fallback
 * route and failure events. All adapter exceptions are swallowed.
 */
export declare class NotificationManagerNavigationManager {
    private readonly options;
    private readonly adapters;
    private readonly pending;
    private readonly readinessSubs;
    private draining;
    private disposed;
    constructor(options: {
        config: NotificationManagerNavigationConfig & {
            fallbackParams?: Record<string, string>;
            maxPending?: number;
        };
        events: NotificationManagerEventBus;
        clock: () => number;
    });
    get adapterList(): NotificationManagerNavigationAdapter[];
    get pendingCount(): number;
    addAdapter(adapter: NotificationManagerNavigationAdapter): void;
    removeAdapter(adapter: NotificationManagerNavigationAdapter): void;
    /**
     * Dispatches a navigation target. Targets whose adapters are not ready are
     * queued (FIFO, bounded by maxPending) and flushed when readiness is
     * signalled. Never throws.
     */
    dispatch(target: NotifyNavigation, options?: {
        notificationId?: string;
        actionId?: string;
    }): Promise<void>;
    private drain;
    private anyReady;
    private isReady;
    private attempt;
    private emitCompleted;
    private emitFailed;
    dispose(): void;
}
/** Minimal deep-link parser that does not rely on the global URL class. */
export interface NotificationManagerParsedDeepLink {
    scheme: string;
    host: string;
    path: string;
    query: Record<string, string>;
}
export declare function parseNotificationManagerDeepLink(link: string): NotificationManagerParsedDeepLink | null;
/** Maps a parsed deep link to a route name and params for React Navigation. */
export type NotificationManagerReactNavigationResolver = (url: NotificationManagerParsedDeepLink, target: NotifyNavigation) => {
    name: string;
    params?: Record<string, string>;
} | null;
export interface NotificationManagerReactNavigationRef {
    isReady(): boolean;
    navigate(name: string, params?: Record<string, string>): void;
    getCurrentRoute?(): {
        name: string;
    } | undefined;
}
export interface NotificationManagerReactNavigationAdapterOptions {
    name?: string;
    deepLinkResolver?: NotificationManagerReactNavigationResolver;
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
export declare class NotificationManagerReactNavigationAdapter implements NotificationManagerNavigationAdapter {
    private readonly navigationRef;
    readonly name: string;
    private readonly readinessListeners;
    private ready;
    private readonly deepLinkResolver?;
    constructor(navigationRef: NotificationManagerReactNavigationRef, options?: NotificationManagerReactNavigationAdapterOptions);
    markReady(): void;
    isReady(): boolean;
    onReadinessChanged(listener: (ready: boolean) => void): () => void;
    private resolve;
    navigate(target: NotifyNavigation): Promise<boolean>;
}
