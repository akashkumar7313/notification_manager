import {
  createEvent,
  type CreateEventInput,
  type NotificationManagerEvent,
} from 'notification-manager-protocol';

export type NotificationManagerEventListener = (event: NotificationManagerEvent) => void;

/**
 * Central event bus. Mirrors Flutter's NotificationManagerEventBus: listeners are invoked
 * synchronously in subscription order inside try/catch, and recent events are
 * kept in a bounded ring buffer for diagnostics.
 */
export class NotificationManagerEventBus {
  private readonly listeners = new Set<NotificationManagerEventListener>();
  private readonly history: NotificationManagerEvent[] = [];
  private disposed = false;

  constructor(
    private readonly options: {
      onEvent?: NotificationManagerEventListener;
      historySize?: number;
      now?: () => Date;
    } = {},
  ) {}

  private get historySize(): number {
    return Math.max(1, this.options.historySize ?? 50);
  }

  /** Most recent events, oldest first. */
  get recent(): NotificationManagerEvent[] {
    return [...this.history];
  }

  get size(): number {
    return this.listeners.size;
  }

  on(listener: NotificationManagerEventListener): () => void {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Alias of [on] for parity with common event-emitter APIs. */
  addListener(listener: NotificationManagerEventListener): () => void {
    return this.on(listener);
  }

  emit(event: NotificationManagerEvent): void {
    if (this.disposed) return;
    this.history.push(event);
    while (this.history.length > this.historySize) this.history.shift();
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch {
        // A faulty consumer listener must never break notification handling.
      }
    }
    try {
      this.options.onEvent?.(event);
    } catch {
      // Swallow consumer callback failures.
    }
  }

  emitNamed(
    name: string,
    options: {
      notificationId?: string;
      attributes?: Record<string, unknown>;
      source?: string;
      timestamp?: Date;
    } = {},
  ): NotificationManagerEvent {
    const sanitized: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(options.attributes ?? {})) {
      if (value === null || value === undefined) continue;
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      ) {
        sanitized[key] = value;
      } else {
        sanitized[key] = String(value);
      }
    }
    const input: CreateEventInput = {
      name,
      attributes: sanitized,
      source: options.source ?? 'sdk',
      timestamp: options.timestamp ?? this.options.now?.() ?? new Date(),
    };
    if (options.notificationId !== undefined) {
      input.notificationId = options.notificationId;
    }
    const event = createEvent(input);
    this.emit(event);
    return event;
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }
}
