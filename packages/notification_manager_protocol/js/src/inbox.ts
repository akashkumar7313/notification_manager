import { NotificationManagerInboxSource, type NotifyInboxItem, type NotifyPayload } from './types';

export { NotificationManagerInboxSource };

export interface MakeInboxItemInput {
  payload: NotifyPayload;
  receivedAt?: Date | string;
  read?: boolean;
  source?: string;
}

/** Creates an inbox entry for a normalised payload. `payload.id` is the key. */
export function makeInboxItem(input: MakeInboxItemInput): NotifyInboxItem {
  const receivedAt = input.receivedAt === undefined ? new Date() : new Date(input.receivedAt);
  return {
    id: input.payload.id,
    payload: input.payload,
    received_at: receivedAt.toISOString(),
    read: input.read ?? false,
    source: input.source ?? NotificationManagerInboxSource.fcm,
  };
}

/** Reads an inbox entry previously serialized with `JSON.stringify`. */
export function parseInboxItem(value: string | Record<string, unknown>): NotifyInboxItem {
  const raw: Record<string, unknown> =
    typeof value === 'string' ? (JSON.parse(value) as Record<string, unknown>) : value;
  if (!raw.payload || typeof raw.payload !== 'object' || Array.isArray(raw.payload)) {
    throw new Error('Inbox item is missing its payload');
  }
  const payload = raw.payload as NotifyPayload;
  return {
    id: payload.id,
    payload,
    received_at:
      typeof raw.received_at === 'string' ? raw.received_at : new Date(0).toISOString(),
    read: raw.read === true,
    source: typeof raw.source === 'string' ? raw.source : NotificationManagerInboxSource.fcm,
  };
}
