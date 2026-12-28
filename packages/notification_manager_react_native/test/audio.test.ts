import { NotificationManagerEventNames } from 'notification-manager-protocol';

import {
  NotificationManagerAudioController,
  audioProgress,
  isActiveAudioStatus,
} from '../src/audio';
import { NotificationManagerEventBus } from '../src/events';
import { InMemoryNativeBridge } from '../src/native';

function setup(
  options: {
    enabled?: boolean;
    allowInsecureUrls?: boolean;
    sdkAllowInsecure?: boolean;
    bridge?: InMemoryNativeBridge;
  } = {},
) {
  const bridge = options.bridge ?? new InMemoryNativeBridge();
  const events = new NotificationManagerEventBus();
  const controller = new NotificationManagerAudioController({
    bridge,
    events,
    config: {
      enabled: options.enabled ?? true,
      allowInsecureUrls: options.allowInsecureUrls ?? false,
      maxCacheBytes: 1024,
      maxFileBytes: 2048,
    },
    allowInsecureUrls: options.sdkAllowInsecure ?? false,
  });
  return { bridge, events, controller };
}

const VALID = {
  id: 'audio_1',
  url: 'https://example.com/audio.mp3',
  title: 'Order update',
  artist: 'Notification Manager',
  album: 'Updates',
  artworkUrl: 'https://example.com/art.png',
};

function errorsOf(events: NotificationManagerEventBus) {
  return events.recent.filter((e) => e.name === NotificationManagerEventNames.audioPlaybackError);
}

describe('NotificationManagerAudioController', () => {
  test('plays a valid request and emits state changes', async () => {
    const { controller, bridge, events } = setup();
    const states: string[] = [];
    controller.subscribe(() => states.push(controller.state.status));
    expect(await controller.playAudioNotification(VALID)).toBe(true);
    expect(bridge.calls.find((c) => c.method === 'audioPlay')?.args[0]).toMatchObject({
      id: 'audio_1',
      url: VALID.url,
      title: VALID.title,
      artist: VALID.artist,
      album: VALID.album,
      artwork_url: VALID.artworkUrl,
      loop: false,
      max_cache_bytes: 1024,
      max_file_bytes: 2048,
      allow_insecure_urls: false,
    });
    expect(controller.state.status).toBe('loading');
    expect(states).toEqual(['loading']);
    const changed = events.recent.filter(
      (e) => e.name === NotificationManagerEventNames.audioPlaybackStateChanged,
    );
    expect(changed).toHaveLength(1);
    expect(changed[0].attributes).toMatchObject({ status: 'loading', audio_id: 'audio_1' });
    expect(errorsOf(events)).toHaveLength(0);
    expect(controller.enabled).toBe(true);
    controller.dispose();
  });

  test('rejects invalid inputs with audio_playback_error and returns false', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...VALID, id: 'bad id' }, 'invalid_audio_id'],
      [{ ...VALID, id: 'x'.repeat(65) }, 'invalid_audio_id'],
      [{ ...VALID, id: '' }, 'invalid_audio_id'],
      [{ ...VALID, url: '' }, 'invalid_audio_url'],
      [{ ...VALID, url: 'not a url' }, 'invalid_audio_url'],
      [{ ...VALID, url: 'https://example.com/a b.mp3' }, 'invalid_audio_url'],
      [{ ...VALID, url: 'https://user:pass@example.com/a.mp3' }, 'invalid_audio_url'],
      [{ ...VALID, url: 'http://example.com/a.mp3' }, 'unsafe_audio_url'],
      [{ ...VALID, url: 'javascript:alert(1)' }, 'unsafe_audio_url'],
      [{ ...VALID, url: 'file:///etc/passwd' }, 'unsafe_audio_url'],
      [{ ...VALID, url: `https://example.com/${'a'.repeat(2048)}` }, 'invalid_audio_url'],
      [{ ...VALID, title: 'x'.repeat(201) }, 'invalid_title'],
      [{ ...VALID, title: 'bad\u0000title' }, 'invalid_title'],
      [{ ...VALID, artist: 'x'.repeat(201) }, 'invalid_artist'],
      [{ ...VALID, album: 'x'.repeat(201) }, 'invalid_album'],
      [{ ...VALID, artworkUrl: 'http://example.com/art.png' }, 'unsafe_artwork_url'],
      [{ ...VALID, artworkUrl: 'blob:https://example.com/art.png' }, 'unsafe_artwork_url'],
      [{ ...VALID, artworkUrl: 'https://exa mple.com/art.png' }, 'invalid_artwork_url'],
    ];
    for (const [request, code] of cases) {
      const { controller, bridge, events } = setup();
      expect(await controller.playAudioNotification(request as never)).toBe(false);
      expect(bridge.calls.filter((c) => c.method === 'audioPlay')).toHaveLength(0);
      expect(errorsOf(events).pop()?.attributes).toMatchObject({
        stage: 'play',
        error_code: code,
      });
      controller.dispose();
    }
  });

  test('allowInsecureUrls in sdk or audio config accepts http URLs', async () => {
    const viaSdk = setup({ sdkAllowInsecure: true });
    expect(
      await viaSdk.controller.playAudioNotification({
        ...VALID,
        url: 'http://example.com/a.mp3',
        artworkUrl: 'http://example.com/art.png',
      }),
    ).toBe(true);
    const viaConfig = setup({ allowInsecureUrls: true });
    expect(
      await viaConfig.controller.playAudioNotification({
        ...VALID,
        url: 'http://example.com/a.mp3',
      }),
    ).toBe(true);
    const disabled = setup({ enabled: false });
    expect(await disabled.controller.playAudioNotification(VALID)).toBe(false);
    expect(errorsOf(disabled.events).pop()?.attributes).toMatchObject({
      stage: 'play',
      error_code: 'audio_disabled',
    });
  });

  test('pause, resume, stop and seek behave like a state machine', async () => {
    const { controller, bridge, events } = setup();
    // Nothing active yet.
    expect(await controller.pause()).toBe(false);
    expect(await controller.resume()).toBe(false);
    expect(await controller.seek(1000)).toBe(false);
    expect(errorsOf(events).map((e) => e.attributes.error_code)).toEqual([
      'no_active_audio',
      'no_active_audio',
      'no_active_audio',
    ]);
    // Stop is idempotent when idle.
    expect(await controller.stop()).toBe(true);
    expect(bridge.calls.filter((c) => c.method === 'audioStop')).toHaveLength(0);

    await controller.playAudioNotification(VALID);
    bridge.audioState = { ...bridge.audioState, status: 'playing', durationMs: 10000 };
    controller.handleNativeState(bridge.audioState);
    expect(controller.state.status).toBe('playing');

    expect(await controller.pause()).toBe(true);
    expect(controller.state.status).toBe('paused');
    // Pausing while already paused does not hit native again.
    const callsBefore = bridge.calls.length;
    expect(await controller.pause()).toBe(true);
    expect(bridge.calls.length).toBe(callsBefore);

    expect(await controller.resume()).toBe(true);
    expect(controller.state.status).toBe('playing');
    const resumedCalls = bridge.calls.length;
    expect(await controller.resume()).toBe(true);
    expect(bridge.calls.length).toBe(resumedCalls);

    expect(await controller.seek(2500)).toBe(true);
    expect(bridge.calls[bridge.calls.length - 1]).toEqual({
      method: 'audioSeek',
      args: [2500],
    });
    expect(await controller.seek(-50)).toBe(true);
    expect(bridge.calls[bridge.calls.length - 1].args[0]).toBe(0);
    expect(await controller.seek(999999)).toBe(true);
    expect(bridge.calls[bridge.calls.length - 1].args[0]).toBe(10000);

    expect(await controller.stop()).toBe(true);
    expect(bridge.calls[bridge.calls.length - 1].method).toBe('audioStop');
    expect(controller.state.status).toBe('stopped');
    controller.dispose();
  });

  test('getPlaybackState refreshes from native and tolerates failures', async () => {
    const { controller, bridge } = setup();
    bridge.audioState = {
      status: 'playing',
      audioId: 'a1',
      url: VALID.url,
      title: 'T',
      positionMs: 4000,
      durationMs: 8000,
    };
    const state = await controller.getPlaybackState();
    expect(state.status).toBe('playing');
    expect(state.positionMs).toBe(4000);
    expect(controller.state.durationMs).toBe(8000);
    expect(audioProgress(controller.state)).toBe(0.5);

    bridge.audioGetState = async () => {
      throw new Error('no player');
    };
    const cached = await controller.getPlaybackState();
    expect(cached.status).toBe('playing');
    controller.dispose();
  });

  test('native errors resolve false and emit audio_playback_error', async () => {
    const bridge = new InMemoryNativeBridge();
    bridge.audioPlay = async () => {
      const error = new Error('download failed') as Error & { code: string };
      error.code = 'download_failed';
      throw error;
    };
    const { controller, events } = setup({ bridge });
    expect(await controller.playAudioNotification(VALID)).toBe(false);
    expect(errorsOf(events).pop()?.attributes).toMatchObject({
      stage: 'play',
      error_code: 'download_failed',
    });

    // A native error state is reported as a playback failure.
    const second = setup();
    await second.controller.playAudioNotification(VALID);
    second.bridge.audioState = {
      status: 'error',
      audioId: 'audio_1',
      positionMs: 0,
      durationMs: 0,
      errorCode: 'http_404',
      errorMessage: 'Not found',
    };
    second.controller.handleNativeState(second.bridge.audioState);
    expect(errorsOf(second.events).pop()?.attributes).toMatchObject({
      stage: 'playback',
      error_code: 'http_404',
    });
    controller.dispose();
    second.controller.dispose();
  });

  test('flagging a non-active request when already paused/resumed; state change events only on transitions', async () => {
    const { controller, events } = setup();
    await controller.playAudioNotification(VALID);
    // Same status + same audio id from a native state event: no new event.
    controller.handleNativeState({
      status: 'loading',
      audioId: 'audio_1',
      position_ms: 10,
      duration_ms: 0,
    });
    expect(
      events.recent.filter((e) => e.name === NotificationManagerEventNames.audioPlaybackStateChanged),
    ).toHaveLength(1);
    // Different status: new event.
    controller.handleNativeState({
      status: 'playing',
      audioId: 'audio_1',
      position_ms: 10,
      duration_ms: 5000,
    });
    expect(
      events.recent.filter((e) => e.name === NotificationManagerEventNames.audioPlaybackStateChanged),
    ).toHaveLength(2);
    // Different audio id with same status: new event.
    controller.handleNativeState({
      status: 'playing',
      audioId: 'audio_2',
      position_ms: 0,
      duration_ms: 5000,
    });
    expect(
      events.recent.filter((e) => e.name === NotificationManagerEventNames.audioPlaybackStateChanged),
    ).toHaveLength(3);
    controller.dispose();
  });

  test('helpers: audioProgress and isActiveAudioStatus', () => {
    expect(audioProgress({ status: 'idle', positionMs: 5, durationMs: 0 })).toBe(0);
    expect(audioProgress({ status: 'playing', positionMs: 150, durationMs: 100 })).toBe(1);
    expect(isActiveAudioStatus('loading')).toBe(true);
    expect(isActiveAudioStatus('playing')).toBe(true);
    expect(isActiveAudioStatus('paused')).toBe(true);
    expect(isActiveAudioStatus('stopped')).toBe(false);
    expect(isActiveAudioStatus('completed')).toBe(false);
    expect(isActiveAudioStatus('error')).toBe(false);
  });
});
