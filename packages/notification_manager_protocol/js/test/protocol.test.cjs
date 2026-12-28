'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const nx = require('../dist/index.js');

const FIXTURES = path.join(__dirname, '..', '..', 'fixtures');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function fixtureFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(dir, f));
}

function issueKeys(issues) {
  return issues.map((i) => `${i.code}@${i.path}`);
}

function optionsFor(fixture) {
  const raw = fixture.options;
  if (!raw) return {};
  return {
    allowInsecureUrls: raw.allowInsecureUrls === true,
    allowedLinkSchemes: raw.allowedLinkSchemes || [],
  };
}

describe('payload fixtures (shared with Dart and native engines)', () => {
  for (const file of fixtureFiles(path.join(FIXTURES, 'payloads'))) {
    const fixture = readJson(file);
    test(fixture.name, () => {
      const expect = fixture.expect;
      const baseOptions = {
        ...optionsFor(fixture),
        ...(fixture.now ? { now: fixture.now } : {}),
        ...(fixture.checkExpiry === true ? { checkExpiry: true } : {}),
      };
      for (const input of [fixture.input, JSON.stringify(fixture.input)]) {
        const result = nx.parsePayload(input, baseOptions);
        assert.equal(result.valid, expect.valid, `${file} valid`);
        assert.deepEqual(issueKeys(result.errors), expect.errors, `${file} errors`);
        assert.deepEqual(issueKeys(result.warnings), expect.warnings, `${file} warnings`);
        if (expect.valid) {
          assert.ok(result.payload, `${file} payload`);
          assert.deepEqual(result.payload, expect.normalized, `${file} normalized`);
          // The normalised payload must be a fixed point: normalise(normalise(x)) === normalise(x).
          const again = nx.parsePayload(JSON.stringify(result.payload), baseOptions);
          assert.equal(again.valid, true);
          assert.deepEqual(again.warnings, []);
          assert.deepEqual(again.payload, expect.normalized, `${file} idempotent`);
        } else {
          assert.equal(result.payload, null);
        }
      }
    });
  }
});

describe('FCM inbound fixtures', () => {
  for (const file of fixtureFiles(path.join(FIXTURES, 'fcm'))) {
    const fixture = readJson(file);
    test(fixture.name, () => {
      const expect = fixture.expect;
      const result = nx.payloadFromFcm(fixture.remote);
      assert.equal(result.valid, expect.valid);
      assert.deepEqual(issueKeys(result.errors), expect.errors);
      assert.deepEqual(issueKeys(result.warnings), expect.warnings);
      if (expect.valid) {
        assert.deepEqual(result.payload, expect.normalized);
      }
    });
  }
});

describe('parser edge cases', () => {
  test('invalid JSON string yields invalid_json', () => {
    const result = nx.parsePayload('{"id": ');
    assert.equal(result.valid, false);
    assert.deepEqual(issueKeys(result.errors), ['invalid_json@$']);
  });

  test('non-string schema_version is invalid_type', () => {
    const result = nx.parsePayload({
      schema_version: 1.0,
      id: 'a',
      type: 'system',
      title: 't',
      body: 'b',
    });
    assert.deepEqual(issueKeys(result.errors), ['invalid_type@schema_version']);
  });

  test('expiry is ignored unless checkExpiry is true', () => {
    const fixture = readJson(path.join(FIXTURES, 'payloads', 'expired.json'));
    const result = nx.parsePayload(fixture.input, {
      now: '2030-01-01T00:00:00Z',
      checkExpiry: false,
    });
    assert.equal(result.valid, true);
    assert.equal(nx.isPayloadExpired(result.payload, new Date('2026-01-01T00:01:01Z')), true);
    assert.equal(nx.isPayloadExpired(result.payload, new Date('2026-01-01T00:00:59Z')), false);
  });

  test('null optional fields are treated as absent without warnings', () => {
    const result = nx.parsePayload({
      schema_version: '1.0',
      id: 'n1',
      type: 'system',
      title: 'Title',
      body: 'Body',
      image: null,
      actions: null,
      in_app: null,
    });
    assert.equal(result.valid, true);
    assert.deepEqual(result.warnings, []);
    assert.equal('image' in result.payload, false);
  });

  test('non-list actions and non-object data are dropped with warnings', () => {
    const result = nx.parsePayload({
      schema_version: '1.0',
      id: 'n2',
      type: 'system',
      title: 'Title',
      body: 'Body',
      actions: 'nope',
      data: ['a', 'b'],
    });
    assert.equal(result.valid, true);
    assert.deepEqual(issueKeys(result.warnings), [
      'dropped_invalid_field@data',
      'dropped_invalid_field@actions',
    ]);
    assert.deepEqual(result.payload.actions, []);
    assert.deepEqual(result.payload.data, {});
  });

  test('too many data entries are truncated once', () => {
    const data = {};
    for (let i = 0; i < 55; i++) data[`k${i}`] = `v${i}`;
    const result = nx.parsePayload({
      schema_version: '1.0',
      id: 'n3',
      type: 'system',
      title: 'Title',
      body: 'Body',
      data,
    });
    assert.equal(result.valid, true);
    assert.equal(Object.keys(result.payload.data).length, nx.NotificationManagerPayloadLimits.maxDataEntries);
    assert.deepEqual(issueKeys(result.warnings), ['too_many_entries@data']);
  });

  test('effectiveStyle derives from type when style is not set', () => {
    const parse = (type, style) =>
      nx.parsePayload({
        schema_version: '1.0',
        id: 's1',
        type,
        title: 'T',
        body: 'B',
        ...(style ? { style } : {}),
      }).payload;
    assert.equal(nx.effectiveStyle(parse('order')), 'order');
    assert.equal(nx.effectiveStyle(parse('chat')), 'chat');
    assert.equal(nx.effectiveStyle(parse('promo')), 'promo');
    assert.equal(nx.effectiveStyle(parse('system')), 'material');
    assert.equal(nx.effectiveStyle(parse('inventory_alert')), 'card');
    assert.equal(nx.effectiveStyle(parse('order', 'minimal')), 'minimal');
    assert.equal(nx.effectiveStyle(parse('order', 'none')), 'none');
  });

  test('action-level navigation is preserved', () => {
    const fixture = readJson(path.join(FIXTURES, 'payloads', 'chat_actions.json'));
    const result = nx.parsePayload(fixture.input);
    const reply = result.payload.actions[0];
    assert.equal(reply.navigation.route, 'chat_reply');
    assert.deepEqual(reply.navigation.params, { chat_id: '42' });
  });

  test('deep-link and image URL policies reject dangerous inputs', () => {
    const badLinks = [
      'javascript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'blob:https://example.com/abc',
      'about:blank',
      '//example.com/path',
      'https://example.com/has space',
      'http://example.com/insecure',
    ];
    for (const link of badLinks) {
      assert.equal(nx.isAllowedDeepLink(link), false, link);
    }
    assert.equal(nx.isAllowedDeepLink('https://example.com/x'), true);
    assert.equal(nx.isAllowedDeepLink('myapp://orders/1'), false);
    assert.equal(nx.isAllowedDeepLink('myapp://orders/1', { allowedLinkSchemes: ['myapp'] }), true);
    assert.equal(nx.isAllowedDeepLink('http://example.com/x', { allowInsecureUrls: true }), true);

    const badImages = [
      'http://example.com/x.png',
      'https://user:pass@example.com/x.png',
      'https://example.com:abc/x.png',
      'https:///nohost.png',
      'file:///tmp/x.png',
      'javascript:alert(1)',
      'https://example.com/a b.png',
    ];
    for (const image of badImages) {
      assert.equal(nx.isAllowedImageUrl(image), false, image);
    }
    assert.equal(nx.isAllowedImageUrl('https://cdn.example.com/a.png?x=1'), true);
    assert.equal(nx.isAllowedImageUrl('https://cdn.example.com:8443/a.png'), true);
    assert.equal(nx.isAllowedImageUrl('http://cdn.example.com/a.png', { allowInsecureUrls: true }), true);
  });

  test('unsafe routes are rejected', () => {
    for (const route of ['../admin', 'a//b', '', '/', 'has space', '<script>']) {
      assert.equal(nx.isSafeRoute(route), false, route);
    }
    for (const route of ['order_details', '/orders/123', 'a/b/c', 'home']) {
      assert.equal(nx.isSafeRoute(route), true, route);
    }
  });
});

describe('FCM outbound mapping', () => {
  function orderPayload(overrides = {}) {
    const result = nx.parsePayload({
      schema_version: '1.0',
      id: 'order_1',
      type: 'order',
      title: 'Order Confirmed',
      body: 'Your order is confirmed',
      image: 'https://example.com/image.jpg',
      navigation: { route: 'order_details', params: { order_id: '123' } },
      data: { order_id: '123' },
      actions: [{ id: 'view_order', title: 'View Order' }],
      badge: 2,
      group: 'orders',
      tag: 'order_123',
      ...overrides,
    });
    assert.equal(result.valid, true);
    return result.payload;
  }

  test('produces notification, data, android and apns sections', () => {
    const payload = orderPayload({ priority: 'high' });
    const message = nx.toFcmMessage(payload, {
      token: 'device-token',
      iosCategory: 'ORDER_ACTIONS',
    });

    assert.equal(message.token, 'device-token');
    assert.deepEqual(message.notification, {
      title: 'Order Confirmed',
      body: 'Your order is confirmed',
    });

    assert.equal(message.data.notification_manager_id, 'order_1');
    assert.equal(message.data.notification_manager_type, 'order');
    assert.deepEqual(JSON.parse(message.data.notification_manager_payload), payload);
    const reparsed = nx.parsePayload(message.data.notification_manager_payload);
    assert.equal(reparsed.valid, true);
    assert.deepEqual(reparsed.payload, payload);

    assert.equal(message.android.priority, 'HIGH');
    assert.deepEqual(message.android.notification, {
      channel_id: 'notification_manager_default',
      tag: 'order_123',
      image: 'https://example.com/image.jpg',
      notification_count: 2,
    });

    assert.deepEqual(message.apns, {
      headers: { 'apns-priority': '10', 'apns-push-type': 'alert' },
      payload: {
        aps: {
          alert: { title: 'Order Confirmed', body: 'Your order is confirmed' },
          badge: 2,
          sound: 'default',
          'thread-id': 'orders',
          category: 'ORDER_ACTIONS',
          'mutable-content': 1,
        },
      },
      fcm_options: { image: 'https://example.com/image.jpg' },
    });
  });

  test('channel, icon and priority options are applied', () => {
    const payload = orderPayload({ priority: 'low', channel: 'orders' });
    const message = nx.toFcmMessage(payload, {
      channelId: 'override_channel',
      androidIcon: 'ic_stat_notify',
    });
    assert.equal(message.android.priority, 'NORMAL');
    assert.equal(message.android.notification.channel_id, 'override_channel');
    assert.equal(message.android.notification.icon, 'ic_stat_notify');
  });

  test('silent / imageless payloads omit sound, mutable-content and fcm_options', () => {
    const result = nx.parsePayload({
      schema_version: '1.0',
      id: 'silent_1',
      type: 'system',
      title: 'Sync complete',
      body: 'All caught up',
      sound: 'none',
      tag: 'sync',
    });
    const message = nx.toFcmMessage(result.payload);
    assert.equal('token' in message, false);
    assert.equal('fcm_options' in message.apns, false);
    const aps = message.apns.payload.aps;
    assert.equal('sound' in aps, false);
    assert.equal('mutable-content' in aps, false);
    assert.equal('category' in aps, false);
    assert.equal(message.android.notification.tag, 'sync');
    assert.equal('image' in message.android.notification, false);
  });

  test('embedded FCM payload round-trips through payloadFromFcm', () => {
    const payload = orderPayload();
    const message = nx.toFcmMessage(payload, { token: 't' });
    const remote = {
      messageId: 'm1',
      sentTime: Date.UTC(2026, 0, 1),
      data: message.data,
      notification: message.notification,
    };
    const result = nx.payloadFromFcm(remote);
    assert.equal(result.valid, true);
    assert.deepEqual(result.payload, payload);
    assert.deepEqual(result.warnings, []);
  });
});

describe('events', () => {
  test('every event name has a declared reliability', () => {
    const names = Object.values(nx.NotificationManagerEventNames);
    for (const name of names) {
      assert.ok(nx.eventReliability(name).length > 0, name);
    }
    assert.equal(nx.eventReliability(nx.NotificationManagerEventNames.notificationRead), 'on_device');
    assert.equal(nx.eventReliability(nx.NotificationManagerEventNames.notificationClicked), 'os_dependent');
    assert.equal(nx.eventReliability('unknown_event'), 'on_device');
  });

  test('event envelope round-trips with UTC timestamp', () => {
    const event = nx.createEvent({
      name: nx.NotificationManagerEventNames.notificationClicked,
      notificationId: 'order_1',
      attributes: { action_id: 'view_order', cold_start: true },
      source: 'native',
      timestamp: '2026-12-28T10:00:00+05:30',
    });
    assert.equal(event.timestamp, '2026-12-28T04:30:00.000Z');
    assert.equal(event.notification_id, 'order_1');
    const again = nx.eventFromMap(JSON.parse(JSON.stringify(event)));
    assert.deepEqual(again, event);
  });

  test('created events have unique ids', () => {
    const ids = new Set();
    for (let i = 0; i < 100; i++) {
      ids.add(nx.createEvent({ name: nx.NotificationManagerEventNames.notificationRead }).id);
    }
    assert.equal(ids.size, 100);
  });
});

describe('inbox item', () => {
  test('round-trips through JSON', () => {
    const fixture = readJson(path.join(FIXTURES, 'payloads', 'order.json'));
    const payload = nx.parsePayload(fixture.input).payload;
    const item = nx.makeInboxItem({
      payload,
      receivedAt: '2026-12-28T04:30:00Z',
      source: nx.NotificationManagerInboxSource.fcm,
    });
    assert.equal(item.id, 'notification_001');
    const again = nx.parseInboxItem(JSON.stringify(item));
    assert.deepEqual(again, item);
    assert.equal(item.read, false);
  });

  test('missing payload throws', () => {
    assert.throws(() => nx.parseInboxItem({ id: 'x' }), /missing its payload/);
  });
});
