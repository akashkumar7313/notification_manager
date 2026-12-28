import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:notification_manager_platform_interface/notification_manager_platform_interface.dart';
import 'package:notification_manager_protocol/notification_manager_protocol.dart';

import '../config.dart';
import '../events.dart';

/// Immutable playback state exposed to UI (progress bars, play/pause buttons).
@immutable
class NotificationManagerAudioPlaybackState {
  const NotificationManagerAudioPlaybackState({
    this.status = NotificationManagerAudioStatus.idle,
    this.audioId,
    this.url,
    this.title,
    this.artist,
    this.artworkUrl,
    this.positionMs = 0,
    this.durationMs = 0,
    this.errorCode,
    this.errorMessage,
  });

  factory NotificationManagerAudioPlaybackState.fromNative(
    NotificationManagerAudioNativeState native,
  ) {
    return NotificationManagerAudioPlaybackState(
      status: native.status,
      audioId: native.audioId,
      url: native.url,
      title: native.title,
      artist: native.artist,
      artworkUrl: native.artworkUrl,
      positionMs: native.positionMs,
      durationMs: native.durationMs,
      errorCode: native.errorCode,
      errorMessage: native.errorMessage,
    );
  }

  final NotificationManagerAudioStatus status;
  final String? audioId;
  final String? url;
  final String? title;
  final String? artist;
  final String? artworkUrl;
  final int positionMs;
  final int durationMs;
  final String? errorCode;
  final String? errorMessage;

  bool get isActive =>
      status == NotificationManagerAudioStatus.loading ||
      status == NotificationManagerAudioStatus.playing ||
      status == NotificationManagerAudioStatus.paused;

  bool get isPlaying => status == NotificationManagerAudioStatus.playing;

  bool get isPaused => status == NotificationManagerAudioStatus.paused;

  Duration get position => Duration(milliseconds: positionMs.clamp(0, 1 << 52));

  Duration get duration => Duration(milliseconds: durationMs.clamp(0, 1 << 52));

  /// `0.0`-`1.0`; `0.0` while the duration is unknown.
  double get progress {
    if (durationMs <= 0) return 0;
    return (positionMs / durationMs).clamp(0.0, 1.0);
  }

  @override
  String toString() =>
      'NotificationManagerAudioPlaybackState(${status.wire}, id: $audioId, $positionMs/$durationMs)';
}

/// Audio notification player at `NotificationManager.instance.audio`.
///
/// Plays a single remote audio notification with native media controls and
/// lock-screen metadata (Android media notification + MediaSession, iOS Now
/// Playing + remote command centre). All methods are failure-safe: validation
/// problems and native errors emit `audio_playback_error` and return `false`
/// (or the last known state for [getPlaybackState]) instead of throwing.
///
/// URLs must be HTTPS unless `allowInsecureUrls` is enabled in
/// [NotificationManagerConfig] or [NotificationManagerAudioConfig]. Titles, artist, album and artwork
/// URL are forwarded to the native media controls as notification metadata;
/// keeping them free of sensitive personal data is the caller's responsibility.
class NotificationManagerAudioController {
  NotificationManagerAudioController({
    required this._platform,
    required this._events,
    required NotificationManagerAudioConfig config,
    bool allowInsecureUrls = false,
  }) : _config = config,
       _insecureAllowed = allowInsecureUrls || config.allowInsecureUrls;

  static final RegExp _audioId = RegExp(r'^[A-Za-z0-9_.:\-]{1,64}$');
  static const int _maxArtistLength = 200;
  static const int _maxAlbumLength = 200;

  final NotificationManagerPlatform _platform;
  final NotificationManagerEventBus _events;
  final NotificationManagerAudioConfig _config;
  final bool _insecureAllowed;

  final ValueNotifier<NotificationManagerAudioPlaybackState> _state =
      ValueNotifier<NotificationManagerAudioPlaybackState>(
        const NotificationManagerAudioPlaybackState(),
      );
  bool _disposed = false;

  /// Current playback state. Rebuild with `ValueListenableBuilder`.
  ValueListenable<NotificationManagerAudioPlaybackState> get state => _state;

  /// Current playback state value.
  NotificationManagerAudioPlaybackState get current => _state.value;

  /// Whether audio notifications are enabled in configuration.
  bool get enabled => _config.enabled;

  /// Starts (or replaces) playback of an audio notification.
  ///
  /// Returns `true` when the native player accepted the request. On success an
  /// `audio_playback_state_changed` event is emitted.
  Future<bool> playAudioNotification({
    required String id,
    required String url,
    String? title,
    String? artist,
    String? album,
    String? artworkUrl,
    bool loop = false,
  }) async {
    if (!_config.enabled) {
      _fail('play', 'audio_disabled');
      return false;
    }
    final String? error = _validate(
      id: id,
      url: url,
      title: title,
      artist: artist,
      album: album,
      artworkUrl: artworkUrl,
    );
    if (error != null) {
      _fail('play', error);
      return false;
    }
    final Map<String, Object?> request = <String, Object?>{
      'id': id,
      'url': url,
      'title': title,
      'artist': artist,
      'album': album,
      'artwork_url': artworkUrl,
      'loop': loop,
      'max_cache_bytes': _config.maxCacheBytes,
      'max_file_bytes': _config.maxFileBytes,
      'allow_insecure_urls': _insecureAllowed,
    };
    try {
      final NotificationManagerAudioNativeState native = await _platform
          .audioPlay(request);
      return _apply(native);
    } catch (error) {
      _fail('play', _errorCode(error));
      return false;
    }
  }

  /// Alias of [playAudioNotification].
  Future<bool> play({
    required String id,
    required String url,
    String? title,
    String? artist,
    String? album,
    String? artworkUrl,
    bool loop = false,
  }) {
    return playAudioNotification(
      id: id,
      url: url,
      title: title,
      artist: artist,
      album: album,
      artworkUrl: artworkUrl,
      loop: loop,
    );
  }

  /// Pauses the active audio notification. Returns `false` (and emits
  /// `audio_playback_error` with `no_active_audio`) when nothing is active.
  Future<bool> pause() => _control(
    'pause',
    _platform.audioPause,
    alreadyInState: (NotificationManagerAudioPlaybackState s) => s.isPaused,
  );

  /// Resumes a paused audio notification.
  Future<bool> resume() => _control(
    'resume',
    _platform.audioResume,
    alreadyInState: (NotificationManagerAudioPlaybackState s) => s.isPlaying,
  );

  /// Stops playback. Idempotent: returns `true` when nothing is playing.
  Future<bool> stop() async {
    if (_disposed) return false;
    if (!_state.value.isActive) return true;
    try {
      final NotificationManagerAudioNativeState native = await _platform
          .audioStop();
      return _apply(native);
    } catch (error) {
      _fail('stop', _errorCode(error));
      return false;
    }
  }

  /// Seeks to [position] (clamped to zero and to the known duration).
  Future<bool> seek(Duration position) async {
    if (_disposed) return false;
    if (!_state.value.isActive) {
      _fail('seek', 'no_active_audio');
      return false;
    }
    int target = position.inMilliseconds;
    if (target < 0) target = 0;
    final int duration = _state.value.durationMs;
    if (duration > 0 && target > duration) target = duration;
    try {
      final NotificationManagerAudioNativeState native = await _platform
          .audioSeek(target);
      return _apply(native);
    } catch (error) {
      _fail('seek', _errorCode(error));
      return false;
    }
  }

  /// Refreshes and returns the playback state from the native player. Returns
  /// the last known state if the native call fails.
  Future<NotificationManagerAudioPlaybackState> getPlaybackState() async {
    if (_disposed) return _state.value;
    try {
      final NotificationManagerAudioNativeState native = await _platform
          .audioGetState();
      _apply(native);
    } catch (_) {
      // Keep the last known state; the native player may not exist in tests.
    }
    return _state.value;
  }

  Future<bool> _control(
    String stage,
    Future<NotificationManagerAudioNativeState> Function() call, {
    required bool Function(NotificationManagerAudioPlaybackState state)
    alreadyInState,
  }) async {
    if (_disposed) return false;
    final NotificationManagerAudioPlaybackState current = _state.value;
    if (!current.isActive) {
      _fail(stage, 'no_active_audio');
      return false;
    }
    if (alreadyInState(current)) return true;
    try {
      final NotificationManagerAudioNativeState native = await call();
      return _apply(native);
    } catch (error) {
      _fail(stage, _errorCode(error));
      return false;
    }
  }

  /// Applies a state reported by the native engine (method result or event).
  void handleNativeState(NotificationManagerAudioNativeState native) {
    _apply(native);
  }

  bool _apply(NotificationManagerAudioNativeState native) {
    if (_disposed) return false;
    final NotificationManagerAudioPlaybackState next =
        NotificationManagerAudioPlaybackState.fromNative(native);
    final NotificationManagerAudioPlaybackState previous = _state.value;
    _state.value = next;
    if (next.status == NotificationManagerAudioStatus.error) {
      _fail('playback', next.errorCode ?? 'playback_error');
      return false;
    }
    if (previous.status != next.status || previous.audioId != next.audioId) {
      _events.emitNamed(
        NotificationManagerEventNames.audioPlaybackStateChanged,
        attributes: <String, Object?>{
          'status': next.status.wire,
          if (next.audioId != null) 'audio_id': next.audioId,
          if (next.durationMs > 0) 'duration_ms': next.durationMs,
        },
      );
    }
    return true;
  }

  String? _validate({
    required String id,
    required String url,
    String? title,
    String? artist,
    String? album,
    String? artworkUrl,
  }) {
    if (!_audioId.hasMatch(id)) return 'invalid_audio_id';
    final String? urlError = _urlError(
      url,
      'invalid_audio_url',
      'unsafe_audio_url',
    );
    if (urlError != null) return urlError;
    if (title != null &&
        !_isValidText(title, NotificationManagerPayloadLimits.maxTitleLength)) {
      return 'invalid_title';
    }
    if (artist != null && !_isValidText(artist, _maxArtistLength)) {
      return 'invalid_artist';
    }
    if (album != null && !_isValidText(album, _maxAlbumLength)) {
      return 'invalid_album';
    }
    if (artworkUrl != null && artworkUrl.isNotEmpty) {
      final String? artError = _urlError(
        artworkUrl,
        'invalid_artwork_url',
        'unsafe_artwork_url',
      );
      if (artError != null) return artError;
    }
    return null;
  }

  static final RegExp _controlCharacters = RegExp(r'[\u0000-\u001f\u007f]');

  bool _isValidText(String value, int maxLength) =>
      value.length <= maxLength && !_controlCharacters.hasMatch(value);

  String? _urlError(String value, String invalidCode, String unsafeCode) {
    if (value.isEmpty ||
        value.length > NotificationManagerPayloadLimits.maxUrlLength) {
      return invalidCode;
    }
    final String? scheme = NotifyLinkPolicy.schemeOf(value);
    if (scheme == null) return invalidCode;
    if (scheme != 'https' && scheme != 'http') return unsafeCode;
    if (scheme == 'http' && !_insecureAllowed) return unsafeCode;
    if (!NotifyLinkPolicy.isAllowedImageUrl(
      value,
      allowInsecureUrls: _insecureAllowed,
    )) {
      return invalidCode;
    }
    return null;
  }

  static String _errorCode(Object error) {
    if (error is PlatformException) return error.code;
    if (error is MissingPluginException) return 'native_unavailable';
    return error.runtimeType.toString();
  }

  void _fail(String stage, String code) {
    if (_disposed) return;
    _events.emitNamed(
      NotificationManagerEventNames.audioPlaybackError,
      attributes: <String, Object?>{'stage': stage, 'error_code': code},
    );
  }

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _state.dispose();
  }
}
