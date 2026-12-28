import {
  isSafeRoute,
  NotificationManagerEventNames,
  type NotifyNavigation,
} from 'notification-manager-protocol';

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

interface QueueEntry {
  target: NotifyNavigation;
  enqueuedAt: number;
  notificationId?: string;
  actionId?: string;
  queuedEventEmitted: boolean;
}

export function isEmptyTarget(target: NotifyNavigation): boolean {
  return !target.route && !target.deep_link;
}

export function schemeOf(link: string): string {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(link.trim());
  return match ? match[1].toLowerCase() : '';
}

function targetAttributes(target: NotifyNavigation): Record<string, unknown> {
  const hasRoute = Boolean(target.route);
  const hasLink = Boolean(target.deep_link);
  const attributes: Record<string, unknown> = {
    target_type:
      hasRoute && hasLink
        ? 'route_and_deep_link'
        : hasRoute
          ? 'route'
          : hasLink
            ? 'deep_link'
            : 'empty',
  };
  if (target.route) attributes.route = target.route;
  if (target.deep_link) attributes.deep_link_scheme = schemeOf(target.deep_link);
  return attributes;
}

/**
 * Navigation engine with readiness queue, ordered adapter dispatch, fallback
 * route and failure events. All adapter exceptions are swallowed.
 */
export class NotificationManagerNavigationManager {
  private readonly adapters: NotificationManagerNavigationAdapter[] = [];
  private readonly pending: QueueEntry[] = [];
  private readonly readinessSubs = new Map<NotificationManagerNavigationAdapter, () => void>();
  private draining = false;
  private disposed = false;

  constructor(
    private readonly options: {
      config: NotificationManagerNavigationConfig & {
        fallbackParams?: Record<string, string>;
        maxPending?: number;
      };
      events: NotificationManagerEventBus;
      clock: () => number;
    },
  ) {}

  get adapterList(): NotificationManagerNavigationAdapter[] {
    return [...this.adapters];
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  addAdapter(adapter: NotificationManagerNavigationAdapter): void {
    if (this.disposed) return;
    if (this.adapters.includes(adapter)) return;
    this.adapters.push(adapter);
    if (adapter.onReadinessChanged) {
      try {
        const unsubscribe = adapter.onReadinessChanged((ready) => {
          if (ready && !this.disposed) {
            void this.drain();
          }
        });
        this.readinessSubs.set(adapter, unsubscribe);
      } catch {
        // An adapter with a broken readiness stream is simply never notified.
      }
    }
    if (this.pending.length > 0) void this.drain();
  }

  removeAdapter(adapter: NotificationManagerNavigationAdapter): void {
    const index = this.adapters.indexOf(adapter);
    if (index >= 0) this.adapters.splice(index, 1);
    const sub = this.readinessSubs.get(adapter);
    if (sub) {
      try {
        sub();
      } catch {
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
  async dispatch(
    target: NotifyNavigation,
    options: { notificationId?: string; actionId?: string } = {},
  ): Promise<void> {
    if (this.disposed) return;
    const normalized: NotifyNavigation = {
      params: { ...(target.params ?? {}) },
    };
    if (target.route) normalized.route = target.route;
    if (target.deep_link) normalized.deep_link = target.deep_link;

    if (isEmptyTarget(normalized)) {
      this.options.events.emitNamed(NotificationManagerEventNames.navigationFailed, {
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
      this.options.events.emitNamed(NotificationManagerEventNames.navigationFailed, {
        notificationId: options.notificationId,
        attributes: {
          ...targetAttributes(normalized),
          reason: 'no_adapter',
          ...(options.actionId ? { action_id: options.actionId } : {}),
        },
      });
      return;
    }

    const entry: QueueEntry = {
      target: normalized,
      enqueuedAt: this.options.clock(),
      queuedEventEmitted: false,
    };
    if (options.notificationId !== undefined) entry.notificationId = options.notificationId;
    if (options.actionId !== undefined) entry.actionId = options.actionId;
    this.pending.push(entry);
    const maxPending = Math.max(1, this.options.config.maxPending ?? 10);
    while (this.pending.length > maxPending) this.pending.shift();
    await this.drain();
    if (!this.disposed && !entry.queuedEventEmitted && this.pending.includes(entry)) {
      entry.queuedEventEmitted = true;
      this.options.events.emitNamed(NotificationManagerEventNames.navigationQueued, {
        notificationId: entry.notificationId,
        attributes: {
          ...targetAttributes(entry.target),
          waiting: this.pending.length,
          ...(entry.actionId ? { action_id: entry.actionId } : {}),
        },
      });
    }
  }

  private async drain(): Promise<void> {
    if (this.disposed || this.draining) return;
    this.draining = true;
    try {
      while (!this.disposed && this.pending.length > 0) {
        if (!(await this.anyReady())) break;
        if (this.disposed || this.pending.length === 0) break;
        const entry = this.pending.shift()!;
        await this.attempt(entry);
      }
    } finally {
      this.draining = false;
    }
  }

  private async anyReady(): Promise<boolean> {
    for (const adapter of [...this.adapters]) {
      if (await this.isReady(adapter)) return true;
    }
    return false;
  }

  private async isReady(adapter: NotificationManagerNavigationAdapter): Promise<boolean> {
    try {
      return Boolean(await adapter.isReady());
    } catch {
      return false;
    }
  }

  private async attempt(entry: QueueEntry): Promise<void> {
    const target = entry.target;
    let lastError: unknown;
    for (const adapter of [...this.adapters]) {
      if (!(await this.isReady(adapter))) continue;
      try {
        if (await adapter.navigate(target)) {
          this.emitCompleted(entry, adapter.name, false);
          return;
        }
      } catch (error) {
        lastError = error;
      }
    }

    const fallbackRoute = this.options.config.fallbackRoute;
    if (
      fallbackRoute &&
      isSafeRoute(fallbackRoute) &&
      fallbackRoute !== target.route
    ) {
      const fallback: NotifyNavigation = {
        route: fallbackRoute,
        params: {
          ...(this.options.config.fallbackParams ?? {}),
          ...(target.params ?? {}),
        },
      };
      for (const adapter of [...this.adapters]) {
        if (!(await this.isReady(adapter))) continue;
        try {
          if (await adapter.navigate(fallback)) {
            this.emitCompleted(entry, adapter.name, true);
            return;
          }
        } catch (error) {
          lastError = error;
        }
      }
    }

    const reason =
      this.adapters.length === 0
        ? 'no_adapter'
        : lastError !== undefined
          ? 'error'
          : 'not_handled';
    this.emitFailed(entry, reason, lastError);
  }

  private emitCompleted(entry: QueueEntry, adapterName: string, fallback: boolean): void {
    if (this.disposed) return;
    this.options.events.emitNamed(NotificationManagerEventNames.navigationCompleted, {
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

  private emitFailed(entry: QueueEntry, reason: string, lastError?: unknown): void {
    if (this.disposed) return;
    const attributes: Record<string, unknown> = {
      ...targetAttributes(entry.target),
      reason,
      queued_ms: Math.max(0, this.options.clock() - entry.enqueuedAt),
      ...(entry.actionId ? { action_id: entry.actionId } : {}),
    };
    if (lastError !== undefined) {
      attributes.error_type =
        lastError instanceof Error ? lastError.name : typeof lastError;
    }
    this.options.events.emitNamed(NotificationManagerEventNames.navigationFailed, {
      notificationId: entry.notificationId,
      attributes,
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const unsubscribe of this.readinessSubs.values()) {
      try {
        unsubscribe();
      } catch {
        // Ignore.
      }
    }
    this.readinessSubs.clear();
    this.pending.length = 0;
  }
}

/** Minimal deep-link parser that does not rely on the global URL class. */
export interface NotificationManagerParsedDeepLink {
  scheme: string;
  host: string;
  path: string;
  query: Record<string, string>;
}

export function parseNotificationManagerDeepLink(link: string): NotificationManagerParsedDeepLink | null {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/.exec(
    link.trim(),
  );
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  const host = decodeURIComponentSafe(match[2] ?? '');
  let path = match[3] ?? '';
  const query: Record<string, string> = {};
  for (const pair of (match[4] ?? '').split('&')) {
    if (!pair) continue;
    const index = pair.indexOf('=');
    const key = index >= 0 ? pair.slice(0, index) : pair;
    const value = index >= 0 ? pair.slice(index + 1) : '';
    query[decodeURIComponentSafe(key)] = decodeURIComponentSafe(value);
  }
  if (path && !path.startsWith('/')) path = `/${path}`;
  return { scheme, host, path, query };
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

/** Maps a parsed deep link to a route name and params for React Navigation. */
export type NotificationManagerReactNavigationResolver = (
  url: NotificationManagerParsedDeepLink,
  target: NotifyNavigation,
) => { name: string; params?: Record<string, string> } | null;

export interface NotificationManagerReactNavigationRef {
  isReady(): boolean;
  navigate(name: string, params?: Record<string, string>): void;
  getCurrentRoute?(): { name: string } | undefined;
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
export class NotificationManagerReactNavigationAdapter implements NotificationManagerNavigationAdapter {
  readonly name: string;
  private readonly readinessListeners = new Set<(ready: boolean) => void>();
  private ready = false;
  private readonly deepLinkResolver?: NotificationManagerReactNavigationResolver;

  constructor(
    private readonly navigationRef: NotificationManagerReactNavigationRef,
    options: NotificationManagerReactNavigationAdapterOptions = {},
  ) {
    this.name = options.name ?? 'react_navigation';
    this.deepLinkResolver = options.deepLinkResolver;
  }

  markReady(): void {
    if (this.ready) return;
    this.ready = true;
    for (const listener of [...this.readinessListeners]) {
      try {
        listener(true);
      } catch {
        // Ignore listener errors.
      }
    }
  }

  isReady(): boolean {
    try {
      return this.ready || this.navigationRef.isReady();
    } catch {
      return this.ready;
    }
  }

  onReadinessChanged(listener: (ready: boolean) => void): () => void {
    this.readinessListeners.add(listener);
    return () => {
      this.readinessListeners.delete(listener);
    };
  }

  private resolve(
    target: NotifyNavigation,
  ): { name: string; params: Record<string, string> } | null {
    if (target.route) {
      return {
        name: target.route.replace(/^\/+/, ''),
        params: { ...(target.params ?? {}) },
      };
    }
    if (!target.deep_link) return null;
    const parsed = parseNotificationManagerDeepLink(target.deep_link);
    if (!parsed) return null;
    if (this.deepLinkResolver) {
      const resolved = this.deepLinkResolver(parsed, target);
      if (!resolved) return null;
      return {
        name: resolved.name,
        params: { ...target.params, ...(resolved.params ?? {}) },
      };
    }
    let path = parsed.path;
    if (parsed.scheme !== 'http' && parsed.scheme !== 'https' && parsed.host) {
      path = `/${parsed.host}${path}`;
    }
    if (!path || path === '/') path = '/home';
    const name = path.replace(/^\/+/, '');
    return {
      name,
      params: { ...parsed.query, ...(target.params ?? {}) },
    };
  }

  async navigate(target: NotifyNavigation): Promise<boolean> {
    if (!this.isReady()) return false;
    const resolved = this.resolve(target);
    if (!resolved) return false;
    try {
      this.navigationRef.navigate(
        resolved.name,
        Object.keys(resolved.params).length > 0 ? resolved.params : undefined,
      );
      return true;
    } catch {
      return false;
    }
  }
}
