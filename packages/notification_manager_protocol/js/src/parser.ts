import {
  ALWAYS_REJECTED_LINK_SCHEMES,
  NOTIFICATION_MANAGER_SCHEMA_VERSION,
  NotificationManagerErrorCodes,
  NotificationManagerInAppPosition,
  NotificationManagerPayloadLimits,
  NotificationManagerPatterns,
  NotificationManagerPriority,
  NotificationManagerSound,
  NotificationManagerStyles,
  NotificationManagerTypes,
  NotificationManagerWarningCodes,
  utf8ByteLength,
} from './constants';
import type {
  NotifyAction,
  NotifyInAppOptions,
  NotifyNavigation,
  NotifyParseResult,
  NotifyPayload,
  NotificationManagerIssue,
  ParsePayloadOptions,
} from './types';

const KNOWN_TOP_LEVEL = new Set([
  'schema_version',
  'id',
  'type',
  'title',
  'body',
  'image',
  'icon',
  'navigation',
  'data',
  'actions',
  'category',
  'channel',
  'priority',
  'sound',
  'vibration',
  'group',
  'tag',
  'badge',
  'style',
  'in_app',
  'created_at',
  'ttl_seconds',
]);
const KNOWN_NAVIGATION = new Set(['route', 'params', 'deep_link']);
const KNOWN_ACTION = new Set(['id', 'title', 'destructive', 'navigation']);
const KNOWN_IN_APP = new Set(['enabled', 'position', 'duration_ms', 'dismissible']);

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:?\d{2})$/;
const WHITESPACE_OR_CONTROL = /[\s\u0000-\u001f]/;

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function trimIsEmpty(value: string): boolean {
  return value.trim().length === 0;
}

/** Whether a deep link is accepted under the current link policy. */
export function isAllowedDeepLink(
  value: string,
  options: { allowInsecureUrls?: boolean; allowedLinkSchemes?: string[] } = {},
): boolean {
  if (value.length === 0 || value.length > NotificationManagerPayloadLimits.maxUrlLength) return false;
  if (WHITESPACE_OR_CONTROL.test(value)) return false;
  const index = value.indexOf(':');
  if (index <= 0) return false;
  const scheme = value.slice(0, index).toLowerCase();
  if (!NotificationManagerPatterns.urlScheme.test(scheme)) return false;
  if ((ALWAYS_REJECTED_LINK_SCHEMES as readonly string[]).includes(scheme)) return false;
  if (scheme === 'https') return true;
  if (scheme === 'http') return options.allowInsecureUrls === true;
  const allowed = (options.allowedLinkSchemes ?? []).map((s) => s.toLowerCase());
  return allowed.includes(scheme);
}

const IMAGE_URL = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)(?:[/?#]|$)/;

/**
 * Whether an image URL is accepted under the current link policy.
 *
 * Deliberately does not use the global `URL` class: React Native ships an
 * incomplete URL polyfill, so this is a small, dependency-free parser that
 * mirrors Dart's `Uri` checks used by the Flutter package.
 */
export function isAllowedImageUrl(
  value: string,
  options: { allowInsecureUrls?: boolean } = {},
): boolean {
  if (value.length === 0 || value.length > NotificationManagerPayloadLimits.maxUrlLength) return false;
  if (WHITESPACE_OR_CONTROL.test(value)) return false;
  const match = IMAGE_URL.exec(value);
  if (!match) return false;
  const scheme = match[1].toLowerCase();
  const okScheme = scheme === 'https' || (scheme === 'http' && options.allowInsecureUrls === true);
  if (!okScheme) return false;
  const authority = match[2];
  // Credentials in URLs are rejected outright (`https://user:pass@host`).
  if (authority.includes('@')) return false;
  let host = authority;
  if (host.startsWith('[')) {
    // IPv6 literal, optionally followed by :port.
    const end = host.indexOf(']');
    if (end <= 1) return false;
    const rest = host.slice(end + 1);
    if (rest.length > 0 && !/^:\d{1,5}$/.test(rest)) return false;
  } else {
    const colon = host.indexOf(':');
    if (colon >= 0) {
      const port = host.slice(colon + 1);
      if (!/^\d{1,5}$/.test(port)) return false;
      host = host.slice(0, colon);
    }
    if (host.length === 0) return false;
  }
  return true;
}

/** Whether a route name is safe to hand to a navigation adapter. */
export function isSafeRoute(route: string): boolean {
  if (route.length === 0 || route.length > NotificationManagerPayloadLimits.maxRouteLength) return false;
  if (route.includes('//') || route.includes('..')) return false;
  return NotificationManagerPatterns.route.test(route);
}

class Context {
  readonly errors: NotificationManagerIssue[] = [];
  readonly warnings: NotificationManagerIssue[] = [];
  private readonly seenWarnings = new Set<string>();

  error(code: string, path: string, message: string): void {
    this.errors.push({ code, path, message });
  }

  warn(code: string, path: string, message: string): void {
    const key = `${code}|${path}`;
    if (this.seenWarnings.has(key)) return;
    this.seenWarnings.add(key);
    this.warnings.push({ code, path, message });
  }
}

function asInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value)
    ? value
    : undefined;
}

function coerceScalar(value: unknown, path: string, ctx: Context): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') {
    ctx.warn(NotificationManagerWarningCodes.coercedToString, path, 'Non-string value coerced to string');
    return value ? 'true' : 'false';
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    ctx.warn(NotificationManagerWarningCodes.coercedToString, path, 'Non-string value coerced to string');
    return String(value);
  }
  return undefined;
}

function parseStringMap(
  rawValue: unknown,
  path: string,
  ctx: Context,
  maxEntries: number,
  maxValueLength: number,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (rawValue === null || rawValue === undefined) return result;
  if (!isPlainObject(rawValue)) {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, `"${path}" must be an object; field dropped`);
    return result;
  }
  let truncated = false;
  for (const [key, value] of Object.entries(rawValue)) {
    if (!NotificationManagerPatterns.dataKey.test(key)) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, `${path}.${key}`, `Invalid key in "${path}"; entry dropped`);
      continue;
    }
    if (Object.keys(result).length >= maxEntries) {
      if (!truncated) {
        ctx.warn(NotificationManagerWarningCodes.tooManyEntries, path, `"${path}" has more than ${maxEntries} entries; extra entries dropped`);
        truncated = true;
      }
      continue;
    }
    const entryPath = `${path}.${key}`;
    const coerced = coerceScalar(value, entryPath, ctx);
    if (coerced === undefined) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, entryPath, 'Value must be a string, number or boolean; entry dropped');
      continue;
    }
    if (coerced.length > maxValueLength) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, entryPath, `Value is longer than ${maxValueLength} characters; entry dropped`);
      continue;
    }
    result[key] = coerced;
  }
  return result;
}

function parseNavigation(
  rawValue: unknown,
  path: string,
  ctx: Context,
  options: ParsePayloadOptions,
): NotifyNavigation | undefined {
  if (rawValue === null || rawValue === undefined) return undefined;
  if (!isPlainObject(rawValue)) {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, `"${path}" must be an object; field dropped`);
    return undefined;
  }
  const nav: NotifyNavigation = { params: {} };

  const route = rawValue.route;
  if (route !== null && route !== undefined) {
    if (typeof route === 'string' && isSafeRoute(route)) {
      nav.route = route;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, `${path}.route`, 'route is invalid or unsafe; field dropped');
    }
  }

  const params = parseStringMap(
    rawValue.params,
    `${path}.params`,
    ctx,
    NotificationManagerPayloadLimits.maxParamEntries,
    NotificationManagerPayloadLimits.maxParamValueLength,
  );
  nav.params = params;

  const deepLink = rawValue.deep_link;
  if (deepLink !== null && deepLink !== undefined) {
    if (typeof deepLink === 'string' && isAllowedDeepLink(deepLink, options)) {
      nav.deep_link = deepLink;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, `${path}.deep_link`, 'deep_link is not allowed by the current link policy; field dropped');
    }
  }

  for (const key of Object.keys(rawValue)) {
    if (!KNOWN_NAVIGATION.has(key)) {
      ctx.warn(NotificationManagerWarningCodes.unknownField, `${path}.${key}`, `Unknown field "${path}.${key}" ignored`);
    }
  }

  if (nav.route === undefined && nav.deep_link === undefined) {
    if (!('route' in rawValue) && !('deep_link' in rawValue)) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, 'navigation has neither a valid route nor deep_link; field dropped');
    }
    return undefined;
  }

  // Rebuild with canonical key order (route?, params, deep_link?) and without
  // keys whose value is undefined.
  const ordered: NotifyNavigation =
    nav.route !== undefined ? { route: nav.route, params: nav.params } : { params: nav.params };
  if (nav.deep_link !== undefined) ordered.deep_link = nav.deep_link;
  return ordered;
}

function parseActions(rawValue: unknown, ctx: Context, options: ParsePayloadOptions): NotifyAction[] {
  const result: NotifyAction[] = [];
  if (rawValue === null || rawValue === undefined) return result;
  if (!Array.isArray(rawValue)) {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'actions', 'actions must be a list; field dropped');
    return result;
  }
  const seenIds = new Set<string>();
  let truncated = false;
  for (let i = 0; i < rawValue.length; i++) {
    const item = rawValue[i];
    const path = `actions[${i}]`;
    if (result.length >= NotificationManagerPayloadLimits.maxActions) {
      if (!truncated) {
        ctx.warn(NotificationManagerWarningCodes.actionsTruncated, 'actions', `At most ${NotificationManagerPayloadLimits.maxActions} actions are supported; extra actions dropped`);
        truncated = true;
      }
      continue;
    }
    if (!isPlainObject(item)) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, 'Action must be an object; dropped');
      continue;
    }
    const id = item.id;
    const title = item.title;
    if (
      typeof id !== 'string' ||
      id.length === 0 ||
      id.length > NotificationManagerPayloadLimits.maxActionIdLength ||
      !NotificationManagerPatterns.id.test(id)
    ) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, 'Action id is missing or invalid; action dropped');
      continue;
    }
    if (typeof title !== 'string' || trimIsEmpty(title) || title.length > NotificationManagerPayloadLimits.maxActionTitleLength) {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, path, 'Action title is missing or invalid; action dropped');
      continue;
    }
    if (seenIds.has(id)) {
      ctx.warn(NotificationManagerWarningCodes.droppedDuplicateAction, `${path}.id`, `Duplicate action id "${id}"; action dropped`);
      continue;
    }
    const destructive = typeof item.destructive === 'boolean' ? item.destructive : false;
    const action: NotifyAction = { id, title, destructive };
    const navigation = parseNavigation(item.navigation, `${path}.navigation`, ctx, options);
    if (navigation !== undefined) action.navigation = navigation;
    for (const key of Object.keys(item)) {
      if (!KNOWN_ACTION.has(key)) {
        ctx.warn(NotificationManagerWarningCodes.unknownField, `${path}.${key}`, `Unknown field "${path}.${key}" ignored`);
      }
    }
    seenIds.add(id);
    result.push(action);
  }
  return result;
}

function parseInApp(rawValue: unknown, ctx: Context): NotifyInAppOptions | undefined {
  if (rawValue === null || rawValue === undefined) return undefined;
  if (!isPlainObject(rawValue)) {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'in_app', 'in_app must be an object; field dropped');
    return undefined;
  }
  const out: NotifyInAppOptions = {};
  if (rawValue.enabled !== null && rawValue.enabled !== undefined) {
    if (typeof rawValue.enabled === 'boolean') out.enabled = rawValue.enabled;
    else ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'in_app.enabled', 'Must be a boolean; field dropped');
  }
  if (rawValue.position !== null && rawValue.position !== undefined) {
    if (
      typeof rawValue.position === 'string' &&
      (NotificationManagerInAppPosition.all as readonly string[]).includes(rawValue.position)
    ) {
      out.position = rawValue.position as NotifyInAppOptions['position'];
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'in_app.position', 'Must be "top" or "bottom"; field dropped');
    }
  }
  if (rawValue.duration_ms !== null && rawValue.duration_ms !== undefined) {
    const n = asInt(rawValue.duration_ms);
    if (n !== undefined && n >= 0 && n <= NotificationManagerPayloadLimits.maxInAppDurationMs) out.duration_ms = n;
    else ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'in_app.duration_ms', `Must be an integer between 0 and ${NotificationManagerPayloadLimits.maxInAppDurationMs}; field dropped`);
  }
  if (rawValue.dismissible !== null && rawValue.dismissible !== undefined) {
    if (typeof rawValue.dismissible === 'boolean') out.dismissible = rawValue.dismissible;
    else ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'in_app.dismissible', 'Must be a boolean; field dropped');
  }
  for (const key of Object.keys(rawValue)) {
    if (!KNOWN_IN_APP.has(key)) {
      ctx.warn(NotificationManagerWarningCodes.unknownField, `in_app.${key}`, `Unknown field "in_app.${key}" ignored`);
    }
  }
  return Object.keys(out).length === 0 ? undefined : out;
}

function toDate(value: Date | string | number): Date | undefined {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * Parses a payload object or JSON string into a normalised NotificationManagerPayload.
 * Mirrors `NotifyPayloadParser.parse` in Dart.
 */
export function parsePayload(input: unknown, options: ParsePayloadOptions = {}): NotifyParseResult {
  let decoded: unknown = input;
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input);
    } catch (e) {
      return {
        payload: null,
        valid: false,
        errors: [
          {
            code: NotificationManagerErrorCodes.invalidJson,
            path: '$',
            message: `Payload is not valid JSON: ${(e as Error).message}`,
          },
        ],
        warnings: [],
      };
    }
  }

  const ctx = new Context();
  if (!isPlainObject(decoded)) {
    ctx.error(NotificationManagerErrorCodes.payloadNotObject, '$', 'Payload must be a JSON object');
    return { payload: null, valid: false, errors: ctx.errors, warnings: ctx.warnings };
  }
  const raw = decoded;

  const rawBytes = utf8ByteLength(JSON.stringify(raw));
  if (rawBytes > NotificationManagerPayloadLimits.maxRawBytes) {
    ctx.error(
      NotificationManagerErrorCodes.payloadTooLarge,
      '$',
      `Payload is ${rawBytes} bytes; maximum is ${NotificationManagerPayloadLimits.maxRawBytes}`,
    );
    return { payload: null, valid: false, errors: ctx.errors, warnings: ctx.warnings };
  }

  const out: Record<string, unknown> = {};

  // ---- schema_version -------------------------------------------------------
  const sv = raw.schema_version;
  if (sv === null || sv === undefined) {
    out.schema_version = NOTIFICATION_MANAGER_SCHEMA_VERSION;
    ctx.warn(NotificationManagerWarningCodes.schemaVersionDefaulted, 'schema_version', `schema_version missing; assuming "${NOTIFICATION_MANAGER_SCHEMA_VERSION}"`);
  } else if (typeof sv !== 'string') {
    ctx.error(NotificationManagerErrorCodes.invalidType, 'schema_version', 'schema_version must be a string');
  } else if (sv !== NOTIFICATION_MANAGER_SCHEMA_VERSION) {
    ctx.error(NotificationManagerErrorCodes.unsupportedSchemaVersion, 'schema_version', `Unsupported schema_version "${sv}" (supported: "${NOTIFICATION_MANAGER_SCHEMA_VERSION}")`);
  } else {
    out.schema_version = sv;
  }

  // ---- required strings -----------------------------------------------------
  const requiredString = (key: string, maxLength: number): string | undefined => {
    const value = raw[key];
    if (value === null || value === undefined) {
      ctx.error(NotificationManagerErrorCodes.missingRequired, key, `Missing required field "${key}"`);
      return undefined;
    }
    if (typeof value !== 'string') {
      ctx.error(NotificationManagerErrorCodes.invalidType, key, `"${key}" must be a string`);
      return undefined;
    }
    if (trimIsEmpty(value)) {
      ctx.error(NotificationManagerErrorCodes.emptyValue, key, `"${key}" must not be empty`);
      return undefined;
    }
    if (value.length > maxLength) {
      ctx.error(NotificationManagerErrorCodes.tooLong, key, `"${key}" is longer than ${maxLength} characters`);
      return undefined;
    }
    return value;
  };

  const id = requiredString('id', NotificationManagerPayloadLimits.maxIdLength);
  if (id !== undefined) {
    if (!NotificationManagerPatterns.id.test(id)) {
      ctx.error(NotificationManagerErrorCodes.invalidFormat, 'id', 'id may only contain letters, digits, "_", ".", ":", "%" and "-"');
    } else {
      out.id = id;
    }
  }

  const type = requiredString('type', NotificationManagerPayloadLimits.maxTypeLength);
  if (type !== undefined) {
    if (!NotificationManagerPatterns.type.test(type)) {
      ctx.error(NotificationManagerErrorCodes.invalidFormat, 'type', 'type may only contain letters, digits, "_", "." and "-"');
    } else {
      out.type = type;
    }
  }

  const title = requiredString('title', NotificationManagerPayloadLimits.maxTitleLength);
  if (title !== undefined) out.title = title;

  const body = requiredString('body', NotificationManagerPayloadLimits.maxBodyLength);
  if (body !== undefined) out.body = body;

  // ---- image / icon ---------------------------------------------------------
  const image = raw.image;
  if (image !== null && image !== undefined) {
    if (typeof image === 'string' && isAllowedImageUrl(image, options)) {
      out.image = image;
    } else {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        'image',
        `image must be an https URL without credentials (max ${NotificationManagerPayloadLimits.maxUrlLength} chars); field dropped`,
      );
    }
  }

  const icon = raw.icon;
  if (icon !== null && icon !== undefined) {
    if (typeof icon === 'string' && icon.length <= NotificationManagerPayloadLimits.maxIconLength && NotificationManagerPatterns.slug.test(icon)) {
      out.icon = icon;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'icon', `icon must match ${NotificationManagerPatterns.slug.source}; field dropped`);
    }
  }

  // ---- navigation -----------------------------------------------------------
  const navigation = parseNavigation(raw.navigation, 'navigation', ctx, options);
  if (navigation !== undefined) out.navigation = navigation;

  // ---- data -----------------------------------------------------------------
  out.data = parseStringMap(
    raw.data,
    'data',
    ctx,
    NotificationManagerPayloadLimits.maxDataEntries,
    NotificationManagerPayloadLimits.maxDataValueLength,
  );

  // ---- actions --------------------------------------------------------------
  out.actions = parseActions(raw.actions, ctx, options);

  // ---- optional fields ------------------------------------------------------
  let category: string | undefined;
  const rawCategory = raw.category;
  if (rawCategory !== null && rawCategory !== undefined) {
    if (typeof rawCategory === 'string' && rawCategory.length <= 64 && NotificationManagerPatterns.slug.test(rawCategory)) {
      category = rawCategory;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'category', 'category must be a slug (max 64 chars); defaulting to type');
    }
  }
  out.category = category ?? type ?? '';

  if (raw.channel !== null && raw.channel !== undefined) {
    if (typeof raw.channel === 'string' && raw.channel.length > 0 && raw.channel.length <= 64 && NotificationManagerPatterns.slug.test(raw.channel)) {
      out.channel = raw.channel;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'channel', `"channel" must match ${NotificationManagerPatterns.slug.source} (max 64 chars); field dropped`);
    }
  }

  const priority = raw.priority;
  if (priority === null || priority === undefined) {
    out.priority = 'normal';
  } else if (typeof priority === 'string' && (NotificationManagerPriority.all as readonly string[]).includes(priority)) {
    out.priority = priority;
  } else {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'priority', `"priority" must be one of ${NotificationManagerPriority.all.join(', ')}; using "normal"`);
    out.priority = 'normal';
  }

  const sound = raw.sound;
  if (sound === null || sound === undefined) {
    out.sound = NotificationManagerSound.defaultSound;
  } else if (
    typeof sound === 'string' &&
    sound.length > 0 &&
    sound.length <= 64 &&
    (sound === NotificationManagerSound.defaultSound || sound === NotificationManagerSound.none || NotificationManagerPatterns.sound.test(sound))
  ) {
    out.sound = sound;
  } else {
    ctx.warn(
      NotificationManagerWarningCodes.droppedInvalidField,
      'sound',
      `sound must be "default", "none" or a sound name matching ${NotificationManagerPatterns.sound.source}; using "default"`,
    );
    out.sound = NotificationManagerSound.defaultSound;
  }

  if (raw.vibration === null || raw.vibration === undefined) {
    out.vibration = true;
  } else if (typeof raw.vibration === 'boolean') {
    out.vibration = raw.vibration;
  } else {
    ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'vibration', '"vibration" must be a boolean; using true');
    out.vibration = true;
  }

  if (raw.group !== null && raw.group !== undefined) {
    if (typeof raw.group === 'string' && raw.group.length > 0 && raw.group.length <= 64 && NotificationManagerPatterns.slug.test(raw.group)) {
      out.group = raw.group;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'group', `"group" must match ${NotificationManagerPatterns.slug.source} (max 64 chars); field dropped`);
    }
  }

  if (raw.tag !== null && raw.tag !== undefined) {
    if (typeof raw.tag === 'string' && raw.tag.length > 0 && raw.tag.length <= NotificationManagerPayloadLimits.maxTagLength && NotificationManagerPatterns.tag.test(raw.tag)) {
      out.tag = raw.tag;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'tag', `"tag" has an invalid format (max ${NotificationManagerPayloadLimits.maxTagLength} chars); field dropped`);
    }
  }

  if (raw.badge !== null && raw.badge !== undefined) {
    const n = asInt(raw.badge);
    if (n !== undefined && n >= 0 && n <= NotificationManagerPayloadLimits.maxBadge) {
      out.badge = n;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'badge', `badge must be an integer between 0 and ${NotificationManagerPayloadLimits.maxBadge}`);
    }
  }

  if (raw.style !== null && raw.style !== undefined) {
    if (typeof raw.style === 'string' && (NotificationManagerStyles.all as readonly string[]).includes(raw.style)) {
      out.style = raw.style;
    } else {
      ctx.warn(NotificationManagerWarningCodes.droppedInvalidField, 'style', `"style" must be one of ${NotificationManagerStyles.all.join(', ')}; field dropped`);
    }
  }

  const inApp = parseInApp(raw.in_app, ctx);
  if (inApp !== undefined) out.in_app = inApp;

  let createdAt: Date | undefined;
  if (raw.created_at !== null && raw.created_at !== undefined) {
    if (typeof raw.created_at === 'string' && ISO_8601.test(raw.created_at)) {
      const parsed = new Date(raw.created_at);
      if (!Number.isNaN(parsed.getTime())) {
        createdAt = parsed;
        out.created_at = parsed.toISOString();
      }
    }
    if (createdAt === undefined) {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        'created_at',
        'created_at must be an ISO-8601 timestamp with timezone (e.g. 2026-01-01T10:00:00Z)',
      );
    }
  }

  let ttlSeconds: number | undefined;
  if (raw.ttl_seconds !== null && raw.ttl_seconds !== undefined) {
    const n = asInt(raw.ttl_seconds);
    if (n !== undefined && n >= NotificationManagerPayloadLimits.minTtlSeconds && n <= NotificationManagerPayloadLimits.maxTtlSeconds) {
      ttlSeconds = n;
      out.ttl_seconds = n;
    } else {
      ctx.warn(
        NotificationManagerWarningCodes.droppedInvalidField,
        'ttl_seconds',
        `ttl_seconds must be an integer between ${NotificationManagerPayloadLimits.minTtlSeconds} and ${NotificationManagerPayloadLimits.maxTtlSeconds}`,
      );
    }
  }

  for (const key of Object.keys(raw)) {
    if (!KNOWN_TOP_LEVEL.has(key)) {
      ctx.warn(NotificationManagerWarningCodes.unknownField, key, `Unknown field "${key}" ignored`);
    }
  }

  if (options.checkExpiry === true && options.now !== undefined && createdAt !== undefined && ttlSeconds !== undefined) {
    const now = toDate(options.now);
    if (now !== undefined && now.getTime() > createdAt.getTime() + ttlSeconds * 1000) {
      ctx.error(
        NotificationManagerErrorCodes.payloadExpired,
        'created_at',
        `Notification expired at ${new Date(createdAt.getTime() + ttlSeconds * 1000).toISOString()}`,
      );
    }
  }

  if (ctx.errors.length > 0) {
    return { payload: null, valid: false, errors: ctx.errors, warnings: ctx.warnings };
  }

  const compactBytes = utf8ByteLength(JSON.stringify(out));
  if (compactBytes > NotificationManagerPayloadLimits.fcmSafeBytes) {
    ctx.warn(
      NotificationManagerWarningCodes.payloadCloseToFcmLimit,
      '$',
      `Normalised payload is ${compactBytes} bytes; keep notification_manager_payload under ${NotificationManagerPayloadLimits.fcmSafeBytes} bytes so the full FCM message stays within 4096 bytes`,
    );
  }

  return { payload: out as unknown as NotifyPayload, valid: true, errors: ctx.errors, warnings: ctx.warnings };
}

/** Returns true when created_at + ttl_seconds is in the past relative to `now`. */
export function isPayloadExpired(payload: NotifyPayload, now: Date = new Date()): boolean {
  if (payload.created_at === undefined || payload.ttl_seconds === undefined) return false;
  const created = new Date(payload.created_at).getTime();
  return now.getTime() > created + payload.ttl_seconds * 1000;
}

/** In-app style to use when none was explicitly provided. */
export function effectiveStyle(payload: NotifyPayload): NotificationManagerStyleForPayload {
  if (payload.style !== undefined) return payload.style;
  switch (payload.type) {
    case NotificationManagerTypes.order:
      return 'order';
    case NotificationManagerTypes.chat:
      return 'chat';
    case NotificationManagerTypes.promo:
      return 'promo';
    case NotificationManagerTypes.system:
      return 'material';
    default:
      return 'card';
  }
}

type NotificationManagerStyleForPayload = NotifyPayload['style'] & string;
