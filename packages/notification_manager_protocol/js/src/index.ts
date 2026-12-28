/**
 * NotificationManager protocol v1.0, TypeScript implementation.
 *
 * Mirrors `packages/notification_manager_protocol/lib/notification_manager_protocol.dart` and shares the
 * fixtures in `packages/notification_manager_protocol/fixtures`.
 */
export * from './constants';
export * from './types';
export {
  effectiveStyle,
  isAllowedDeepLink,
  isAllowedImageUrl,
  isPayloadExpired,
  isSafeRoute,
  parsePayload,
} from './parser';
export { makeNavigation, payloadFromFcm, toFcmMessage } from './fcm';
export * from './events';
export * from './inbox';
