import {
  NotificationManagerEventNames,
  NotificationManagerStyles,
  type NotifyAction,
  type NotifyPayload,
} from 'notification-manager-protocol';

import type { NotificationManagerEventBus } from './events';
import { resolveInAppConfig } from './config';
import type { NotificationManagerInAppConfig, ResolvedInAppConfig } from './types';

export type NotificationManagerInAppDismissReason =
  | 'user'
  | 'timeout'
  | 'tap'
  | 'action'
  | 'programmatic';

export interface NotificationManagerInAppMessage {
  entryId: number;
  payload: NotifyPayload;
  style: string;
  position: 'top' | 'bottom';
  durationMs: number;
  dismissible: boolean;
  enqueuedAt: number;
  isModal: boolean;
}

export interface NotificationManagerInAppSnapshot {
  current: NotificationManagerInAppMessage | null;
  pendingCount: number;
  version: number;
  hostAttached: boolean;
}

export function normalizeNotificationManagerInAppStyle(style: string | undefined | null): string {
  if (!style) return 'card';
  if (style === 'none') return 'none';
  return (NotificationManagerStyles.all as readonly string[]).includes(style) ? style : 'card';
}

/**
 * Queue + state machine for the custom in-app UI. React hosts subscribe via
 * `subscribe`/`getSnapshot` (compatible with useSyncExternalStore).
 */
export class NotificationManagerInAppController {
  private config: ResolvedInAppConfig;
  private readonly pending: NotificationManagerInAppMessage[] = [];
  private current: NotificationManagerInAppMessage | null = null;
  private entryCounter = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private remainingMillis = 0;
  private timerStartedAt = 0;
  private appResumed = true;
  private hostCount = 0;
  private disposed = false;
  private version = 0;
  private snapshot: NotificationManagerInAppSnapshot = {
    current: null,
    pendingCount: 0,
    version: 0,
    hostAttached: false,
  };
  private readonly listeners = new Set<() => void>();

  onTap?: (payload: NotifyPayload) => void;
  onAction?: (payload: NotifyPayload, action: NotifyAction) => void;
  onDismiss?: (
    payload: NotifyPayload,
    reason: NotificationManagerInAppDismissReason,
  ) => void;

  constructor(
    options: {
      config?: NotificationManagerInAppConfig;
      events: NotificationManagerEventBus;
      clock?: () => number;
    },
  ) {
    this.config = resolveInAppConfig(options.config);
    this.events = options.events;
    this.clock = options.clock ?? (() => Date.now());
  }

  private readonly events: NotificationManagerEventBus;
  private readonly clock: () => number;

  get resolvedConfig(): ResolvedInAppConfig {
    return this.config;
  }

  get currentMessage(): NotificationManagerInAppMessage | null {
    return this.current;
  }

  get pendingMessages(): NotificationManagerInAppMessage[] {
    return [...this.pending];
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get isShowing(): boolean {
    return this.current !== null;
  }

  get hostAttached(): boolean {
    return this.hostCount > 0;
  }

  get appIsResumed(): boolean {
    return this.appResumed;
  }

  /** Remaining auto-dismiss time for the current message, if timed. */
  get remainingMs(): number | null {
    if (!this.current || this.current.durationMs <= 0) return null;
    if (this.timer === null) return this.remainingMillis;
    return Math.max(0, this.remainingMillis - (this.clock() - this.timerStartedAt));
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): NotificationManagerInAppSnapshot => this.snapshot;

  private emitChange(): void {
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
      } catch {
        // Ignore consumer errors.
      }
    }
  }

  isEligible(payload: NotifyPayload): boolean {
    if (!this.config.enabled) return false;
    if (payload.in_app?.enabled === false) return false;
    return normalizeNotificationManagerInAppStyle(payload.style) !== 'none';
  }

  /**
   * Queues a notification for custom in-app display. Returns false when the
   * message is not eligible (disabled, style none, invalid payload).
   */
  requestDisplay(payload: NotifyPayload): boolean {
    if (this.disposed) return false;
    if (!payload || !payload.id) return false;
    if (!this.isEligible(payload)) return false;

    const style = normalizeNotificationManagerInAppStyle(payload.style);
    const position = payload.in_app?.position ?? this.config.defaultPosition;
    const durationMs =
      payload.in_app?.duration_ms !== undefined
        ? Math.max(0, payload.in_app.duration_ms)
        : this.config.defaultDurationMs;
    const dismissible =
      payload.in_app?.dismissible ?? this.config.defaultDismissible;

    const message: NotificationManagerInAppMessage = {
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
      const dropped = this.pending.shift()!;
      this.events.emitNamed(NotificationManagerEventNames.inAppMessageDisplayError, {
        notificationId: dropped.payload.id,
        attributes: { code: 'queue_overflow', style: dropped.style },
      });
    }
    this.maybeAdvance();
    this.emitChange();
    return true;
  }

  attachHost(): void {
    this.hostCount += 1;
    if (this.hostCount === 1) {
      this.maybeAdvance();
      this.emitChange();
    }
  }

  detachHost(): void {
    if (this.hostCount === 0) return;
    this.hostCount -= 1;
    if (this.hostCount === 0) {
      this.pauseTimer();
      this.emitChange();
    }
  }

  setAppResumed(resumed: boolean): void {
    if (this.appResumed === resumed) return;
    this.appResumed = resumed;
    if (!resumed) {
      if (this.config.pauseWhenBackgrounded) this.pauseTimer();
    } else if (this.current) {
      this.resumeTimer();
      this.maybeAdvance();
    } else {
      this.maybeAdvance();
    }
    this.emitChange();
  }

  tap(entryId?: number): void {
    const message = this.guardedCurrent(entryId);
    if (!message) return;
    this.events.emitNamed(NotificationManagerEventNames.inAppMessageClicked, {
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

  selectAction(actionId: string, entryId?: number): void {
    const message = this.guardedCurrent(entryId);
    if (!message) return;
    const action = message.payload.actions.find((candidate) => candidate.id === actionId);
    if (!action) {
      this.emitDisplayError(message, 'unknown_action');
      return;
    }
    this.events.emitNamed(NotificationManagerEventNames.inAppMessageClicked, {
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

  dismiss(entryId?: number, reason: NotificationManagerInAppDismissReason = 'user'): void {
    const message = this.guardedCurrent(entryId);
    if (!message) return;
    if (reason === 'user' && !message.dismissible) return;
    this.finish(message, reason);
  }

  clear(reason: NotificationManagerInAppDismissReason = 'programmatic'): void {
    const message = this.guardedCurrent();
    this.pending.length = 0;
    if (message) {
      this.finish(message, reason);
    } else {
      this.emitChange();
    }
  }

  private guardedCurrent(entryId?: number): NotificationManagerInAppMessage | null {
    const message = this.current;
    if (!message) return null;
    if (entryId !== undefined && message.entryId !== entryId) return null;
    return message;
  }

  private finish(message: NotificationManagerInAppMessage, reason: NotificationManagerInAppDismissReason): void {
    if (this.current !== message) return;
    this.cancelTimer();
    this.current = null;
    this.emitChange();
    this.events.emitNamed(NotificationManagerEventNames.inAppMessageDismissed, {
      notificationId: message.payload.id,
      attributes: { style: message.style, reason },
    });
    this.onDismiss?.(message.payload, reason);
    this.maybeAdvance();
    this.emitChange();
  }

  private maybeAdvance(): void {
    if (this.disposed || this.current || this.pending.length === 0) return;
    if (this.hostCount === 0) return;
    if (this.config.pauseWhenBackgrounded && !this.appResumed) return;
    const next = this.pending.shift()!;
    this.current = next;
    this.events.emitNamed(NotificationManagerEventNames.inAppMessageImpression, {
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
    } else {
      this.remainingMillis = 0;
    }
    this.emitChange();
  }

  private startTimer(): void {
    this.cancelTimer();
    if (!this.current || this.current.durationMs <= 0) return;
    if (!this.appResumed) return;
    this.timerStartedAt = this.clock();
    const expected = this.current.entryId;
    this.timer = setTimeout(() => {
      this.timer = null;
      const message = this.current;
      if (!message || message.entryId !== expected) return;
      this.remainingMillis = 0;
      this.finish(message, 'timeout');
    }, this.remainingMillis);
  }

  private pauseTimer(): void {
    if (this.timer !== null) {
      const elapsed = this.clock() - this.timerStartedAt;
      this.remainingMillis = Math.max(0, this.remainingMillis - elapsed);
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private resumeTimer(): void {
    if (this.current && this.current.durationMs > 0 && this.timer === null) {
      this.startTimer();
    }
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private emitDisplayError(message: NotificationManagerInAppMessage, code: string): void {
    this.events.emitNamed(NotificationManagerEventNames.inAppMessageDisplayError, {
      notificationId: message.payload.id,
      attributes: { code, style: message.style },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer();
    this.pending.length = 0;
    this.current = null;
    this.listeners.clear();
  }
}
