import 'package:plugin_platform_interface/plugin_platform_interface.dart';

import 'method_channel_notification_manager.dart';
import 'types.dart';

/// Platform contract implemented by the native NotificationManager engines.
///
/// All methods exchange plain maps so the contract is easy to mirror in
/// Kotlin and Swift. Payloads passed to [showLocalNotification] and
/// [scheduleLocalNotification] are already normalised by `notification_manager_protocol`,
/// so native code can rely on their field set and value types.
abstract class NotificationManagerPlatform extends PlatformInterface {
  NotificationManagerPlatform() : super(token: _token);

  static final Object _token = Object();

  static NotificationManagerPlatform _instance =
      MethodChannelNotificationManager();

  /// The current platform implementation. Defaults to [MethodChannelNotificationManager].
  static NotificationManagerPlatform get instance => _instance;

  static set instance(NotificationManagerPlatform instance) {
    PlatformInterface.verifyToken(instance, _token);
    _instance = instance;
  }

  /// Configures the engine: `defaultChannelId`, `defaultChannelName`,
  /// `defaultChannelDescription`, `defaultIcon`, `notificationColor`,
  /// `dedupWindowMs`, `channels` (list), `audio` ({maxCacheBytes,
  /// maxFileBytes, allowInsecureUrls}), `allowInsecureUrls`.
  Future<void> initialize(Map<String, Object?> config);

  Future<NotificationManagerPermissionStatus> requestPermission();

  Future<NotificationManagerPermissionStatus> getPermissionStatus();

  Future<void> openNotificationSettings();

  /// Shows a notification now. Returns whether it was displayed or suppressed
  /// by the native dedup ledger.
  Future<NotificationManagerShowResult> showLocalNotification(
    Map<String, Object?> request,
  );

  /// Schedules a notification at the absolute UTC instant
  /// `request['scheduled_at_ms']`. Re-scheduling the same payload id replaces
  /// the previous pending notification.
  Future<void> scheduleLocalNotification(Map<String, Object?> request);

  Future<void> cancelLocalNotification(String id);

  Future<void> cancelAllLocalNotifications();

  /// Returns `[{payload: Map, scheduled_at_ms: int}]`.
  Future<List<Map<String, Object?>>> getPendingLocalNotifications();

  Future<void> createNotificationChannel(
    NotificationManagerNotificationChannel channel,
  );

  Future<void> deleteNotificationChannel(String id);

  Future<List<NotificationManagerNotificationChannel>>
  getNotificationChannels();

  Future<void> setBadgeCount(int count);

  Future<int> getBadgeCount();

  /// The local notification tap that launched the app, consumed once.
  /// Returns `{payload: Map, action_id: String?, from_local: true}` or `null`.
  Future<Map<String, Object?>?> getInitialNotification();

  // ---- audio notification player -----------------------------------------

  /// `{id, url, title?, artist?, album?, artwork_url?, duration_ms?, loop?}`
  Future<NotificationManagerAudioNativeState> audioPlay(
    Map<String, Object?> request,
  );

  Future<NotificationManagerAudioNativeState> audioPause();

  Future<NotificationManagerAudioNativeState> audioResume();

  Future<NotificationManagerAudioNativeState> audioStop();

  Future<NotificationManagerAudioNativeState> audioSeek(int positionMs);

  Future<NotificationManagerAudioNativeState> audioGetState();

  /// Native events: `notification_tap`, `notification_dismissed`,
  /// `audio_state`. The stream is a broadcast stream shared by all listeners.
  Stream<Map<String, Object?>> get events;
}
