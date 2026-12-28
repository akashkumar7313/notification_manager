import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NotificationManagerEventNames, type NotifyPayload } from 'notification-manager-protocol';

import { NotificationManagerEventBus } from '../src/events';
import {
  NotificationManagerInAppController,
  normalizeNotificationManagerInAppStyle,
  type NotificationManagerInAppMessage,
} from '../src/inAppController';
import { NotificationManagerInAppHost } from '../src/inAppHost';
import type { NotificationManagerInAppConfig } from '../src/types';
import { makePayload } from './helpers';

function createController(
  config: NotificationManagerInAppConfig = {},
  clock: () => number = () => 1_700_000_000_000,
) {
  const events = new NotificationManagerEventBus();
  const controller = new NotificationManagerInAppController({
    config,
    events,
    clock,
  });
  return { controller, events };
}

function eventsNamed(events: NotificationManagerEventBus, name: string) {
  return events.recent.filter((e) => e.name === name);
}

describe('NotificationManagerInAppController', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test('normalizes styles', () => {
    expect(normalizeNotificationManagerInAppStyle(undefined)).toBe('card');
    expect(normalizeNotificationManagerInAppStyle('none')).toBe('none');
    expect(normalizeNotificationManagerInAppStyle('promo')).toBe('promo');
    expect(normalizeNotificationManagerInAppStyle('bogus')).toBe('card');
  });

  test('eligibility rules: config disabled, payload in_app disabled, style none, missing id', () => {
    const disabled = createController({ enabled: false });
    expect(disabled.controller.requestDisplay(makePayload())).toBe(false);
    expect(disabled.controller.isEligible(makePayload())).toBe(false);

    const { controller } = createController();
    expect(controller.requestDisplay(makePayload({ id: '' }))).toBe(false);
    expect(
      controller.isEligible(makePayload({ in_app: { enabled: false } })),
    ).toBe(false);
    expect(controller.isEligible(makePayload({ style: 'none' }))).toBe(false);
    expect(
      controller.isEligible(
        makePayload({ style: 'anything' as unknown as NotifyPayload['style'] }),
      ),
    ).toBe(true);
  });

  test('messages stay queued until a host is attached, then display in order', () => {
    const { controller, events } = createController({ maxQueue: 4 });
    expect(controller.requestDisplay(makePayload({ id: 'one', title: 'One' }))).toBe(true);
    expect(controller.requestDisplay(makePayload({ id: 'two', title: 'Two' }))).toBe(true);
    expect(controller.currentMessage).toBeNull();
    expect(controller.pendingCount).toBe(2);
    expect(controller.isShowing).toBe(false);

    controller.attachHost();
    expect(controller.isShowing).toBe(true);
    expect(controller.currentMessage?.payload.id).toBe('one');
    expect(controller.pendingCount).toBe(1);
    expect(controller.remainingMs).toBe(5000);
    const impression = eventsNamed(events, NotificationManagerEventNames.inAppMessageImpression);
    expect(impression).toHaveLength(1);
    expect(impression[0].attributes).toMatchObject({
      style: 'card',
      position: 'top',
      queued_ms: 0,
    });

    controller.tap();
    expect(controller.currentMessage?.payload.id).toBe('two');
    expect(controller.pendingCount).toBe(0);
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDismissed)[0].attributes,
    ).toMatchObject({
      reason: 'tap',
    });
    controller.detachHost();
  });

  test('queue overflow drops the oldest pending message and reports an error', () => {
    const { controller, events } = createController({ maxQueue: 2 });
    controller.requestDisplay(makePayload({ id: 'm1' }));
    controller.requestDisplay(makePayload({ id: 'm2' }));
    controller.requestDisplay(makePayload({ id: 'm3' }));
    expect(controller.pendingMessages.map((m) => m.payload.id)).toEqual(['m2', 'm3']);
    const error = eventsNamed(events, NotificationManagerEventNames.inAppMessageDisplayError)[0];
    expect(error.notification_id).toBe('m1');
    expect(error.attributes).toMatchObject({ code: 'queue_overflow', style: 'card' });
  });

  test('auto-dismisses after the configured duration and advances the queue', async () => {
    jest.useFakeTimers();
    const now = 1000;
    const { controller, events } = createController(
      { defaultDurationMs: 3000 },
      () => now,
    );
    controller.attachHost();
    await act(async () => {
      controller.requestDisplay(makePayload({ id: 'timed' }));
      controller.requestDisplay(makePayload({ id: 'next' }));
    });
    expect(controller.currentMessage?.payload.id).toBe('timed');
    expect(controller.remainingMs).toBe(3000);

    await act(async () => {
      jest.advanceTimersByTime(2999);
    });
    expect(controller.currentMessage?.payload.id).toBe('timed');
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(controller.currentMessage?.payload.id).toBe('next');
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDismissed)[0].attributes,
    ).toMatchObject({
      reason: 'timeout',
    });
    controller.detachHost();
  });

  test('payload in_app overrides and duration 0 persists until dismissed', async () => {
    jest.useFakeTimers();
    const { controller } = createController({ defaultDurationMs: 1000 });
    controller.attachHost();
    await act(async () => {
      controller.requestDisplay(
        makePayload({
          id: 'sticky',
          in_app: { position: 'bottom', duration_ms: 0, dismissible: false },
        }),
      );
    });
    const message = controller.currentMessage;
    expect(message?.position).toBe('bottom');
    expect(message?.durationMs).toBe(0);
    expect(message?.dismissible).toBe(false);
    expect(controller.remainingMs).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(60000);
    });
    expect(controller.currentMessage?.payload.id).toBe('sticky');
    controller.dismiss(undefined, 'user');
    expect(controller.currentMessage?.payload.id).toBe('sticky');
    controller.dismiss(undefined, 'programmatic');
    expect(controller.currentMessage).toBeNull();
    controller.detachHost();
  });

  test('timers pause while the app is backgrounded and resume on foreground', async () => {
    jest.useFakeTimers();
    let now = 0;
    const { controller } = createController({ defaultDurationMs: 2000 }, () => now);
    controller.attachHost();
    await act(async () => {
      controller.requestDisplay(makePayload({ id: 'paused_timer' }));
    });
    now = 500;
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(controller.remainingMs).toBe(1500);
    controller.setAppResumed(false);
    now = 1000;
    expect(controller.remainingMs).toBe(1500);
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(controller.currentMessage?.payload.id).toBe('paused_timer');
    controller.setAppResumed(true);
    expect(controller.remainingMs).toBe(1500);
    now = 2500;
    await act(async () => {
      jest.advanceTimersByTime(1499);
    });
    expect(controller.currentMessage?.payload.id).toBe('paused_timer');
    now = 4000;
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(controller.currentMessage).toBeNull();
    controller.detachHost();
  });

  test('messages queued while backgrounded wait until the app resumes', () => {
    const { controller } = createController({ pauseWhenBackgrounded: true });
    controller.attachHost();
    controller.setAppResumed(false);
    controller.requestDisplay(makePayload({ id: 'later' }));
    expect(controller.currentMessage).toBeNull();
    controller.setAppResumed(true);
    expect(controller.currentMessage?.payload.id).toBe('later');
    controller.detachHost();
  });

  test('detachHost pauses the timer and keeps the current message', async () => {
    jest.useFakeTimers();
    const { controller } = createController({ defaultDurationMs: 1000 });
    controller.attachHost();
    await act(async () => {
      controller.requestDisplay(makePayload({ id: 'host_detached' }));
    });
    controller.detachHost();
    expect(controller.hostAttached).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(controller.currentMessage?.payload.id).toBe('host_detached');
  });

  test('tap and action callbacks, unknown actions and dismissal', () => {
    const { controller, events } = createController();
    const onTap = jest.fn();
    const onAction = jest.fn();
    const onDismiss = jest.fn();
    controller.onTap = onTap;
    controller.onAction = onAction;
    controller.onDismiss = onDismiss;
    controller.attachHost();
    const payload = makePayload({
      id: 'actionable',
      actions: [
        { id: 'view', title: 'View', destructive: false },
        { id: 'delete', title: 'Delete', destructive: true },
      ],
    });
    controller.requestDisplay(payload);
    const entryId = controller.currentMessage!.entryId;
    expect(entryId).toBeGreaterThan(0);

    // Unknown action: error event and message stays.
    controller.selectAction('nope', entryId);
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDisplayError)[0].attributes,
    ).toMatchObject({
      code: 'unknown_action',
    });
    expect(controller.currentMessage?.payload.id).toBe('actionable');
    // Stale entry id is ignored.
    controller.tap(entryId + 99);
    expect(controller.currentMessage?.payload.id).toBe('actionable');

    controller.selectAction('view', entryId);
    expect(onAction).toHaveBeenCalledWith(payload, payload.actions[0]);
    expect(onDismiss).toHaveBeenCalledWith(payload, 'action');
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageClicked)[0].attributes,
    ).toMatchObject({
      action: 'action',
      action_id: 'view',
    });
    expect(controller.currentMessage).toBeNull();

    controller.requestDisplay(payload);
    controller.tap();
    expect(onTap).toHaveBeenCalledWith(payload);
    expect(eventsNamed(events, NotificationManagerEventNames.inAppMessageClicked)).toHaveLength(2);
    controller.detachHost();
  });

  test('dismiss user requires dismissible; clear removes everything', () => {
    const { controller, events } = createController();
    controller.attachHost();
    controller.requestDisplay(makePayload({ id: 'a', in_app: { dismissible: false } }));
    controller.requestDisplay(makePayload({ id: 'b' }));
    controller.dismiss();
    expect(controller.currentMessage?.payload.id).toBe('a');
    controller.clear();
    expect(controller.currentMessage).toBeNull();
    expect(controller.pendingCount).toBe(0);
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDismissed)[0].attributes,
    ).toMatchObject({
      reason: 'programmatic',
    });
    controller.detachHost();
  });

  test('consumer listener errors never break the controller', () => {
    const { controller } = createController();
    controller.attachHost();
    controller.subscribe(() => {
      throw new Error('listener boom');
    });
    expect(() => controller.requestDisplay(makePayload({ id: 'robust' }))).not.toThrow();
    expect(controller.currentMessage?.payload.id).toBe('robust');
    controller.detachHost();
  });
});

// ---------------------------------------------------------------------------
// Component tests
// ---------------------------------------------------------------------------

function renderHost(
  controller: NotificationManagerInAppController,
  props: Partial<React.ComponentProps<typeof NotificationManagerInAppHost>> = {},
) {
  return render(
    <NotificationManagerInAppHost controller={controller} {...props}>
      <Text>App Content</Text>
    </NotificationManagerInAppHost>,
  );
}

describe('NotificationManagerInAppHost', () => {
  test('renders children and shows nothing until a message is requested', async () => {
    const { controller } = createController({ animation: { type: 'none' } });
    await renderHost(controller);
    expect(screen.getByText('App Content')).toBeTruthy();
    expect(screen.queryByText('Hello card')).toBeNull();
    await act(async () => {
      controller.requestDisplay(
        makePayload({ id: 'ui_1', title: 'Hello card', body: 'Body text' }),
      );
    });
    expect(screen.getByText('Hello card')).toBeTruthy();
    expect(screen.getByText('Body text')).toBeTruthy();
    expect(screen.getByText('App Content')).toBeTruthy();
  });

  test('card: tapping the message triggers tap handling and hides it', async () => {
    const { controller, events } = createController({ animation: { type: 'none' } });
    const onTap = jest.fn();
    controller.onTap = onTap;
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(
        makePayload({ id: 'tap_ui', title: 'Tap me', body: 'Tap body' }),
      );
    });
    await fireEvent.press(screen.getByText('Tap me'));
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDismissed)[0].attributes.reason,
    ).toBe('tap');
    expect(screen.queryByText('Tap me')).toBeNull();
  });

  test('action buttons report actions and dismiss the message', async () => {
    const { controller, events } = createController({ animation: { type: 'none' } });
    const onAction = jest.fn();
    controller.onAction = onAction;
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(
        makePayload({
          id: 'action_ui',
          title: 'Order ready',
          body: 'Collect now',
          actions: [
            { id: 'track', title: 'Track order', destructive: false },
            { id: 'cancel', title: 'Cancel order', destructive: true },
          ],
        }),
      );
    });
    expect(screen.getByText('Track order')).toBeTruthy();
    await fireEvent.press(screen.getByText('Cancel order'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][1]).toMatchObject({ id: 'cancel', destructive: true });
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageClicked)[0].attributes,
    ).toMatchObject({
      action_id: 'cancel',
    });
    expect(screen.queryByText('Order ready')).toBeNull();
  });

  test('close button dismisses dismissible messages', async () => {
    const { controller, events } = createController({ animation: { type: 'none' } });
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(makePayload({ id: 'close_ui', title: 'Closable', body: 'x' }));
    });
    await fireEvent.press(screen.getByLabelText('Dismiss notification'));
    expect(controller.currentMessage).toBeNull();
    expect(
      eventsNamed(events, NotificationManagerEventNames.inAppMessageDismissed)[0].attributes.reason,
    ).toBe('user');
    expect(screen.queryByText('Closable')).toBeNull();
  });

  test('non-dismissible messages hide the close button and ignore user dismissal', async () => {
    const { controller } = createController({ animation: { type: 'none' } });
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(
        makePayload({
          id: 'sticky_ui',
          title: 'Important',
          body: 'Must act',
          in_app: { dismissible: false, duration_ms: 0 },
        }),
      );
    });
    expect(screen.queryByLabelText('Dismiss notification')).toBeNull();
    await act(async () => {
      controller.dismiss();
    });
    expect(screen.getByText('Important')).toBeTruthy();
  });

  test.each([
    ['minimal', { id: 's_min', title: 'Minimal title', body: 'Minimal body' }, 'Minimal title'],
    ['material', { id: 's_mat', title: 'Material title', body: 'Material body' }, 'Material title'],
    ['card', { id: 's_card', title: 'Card title', body: 'Card body' }, 'Card title'],
    ['promo', { id: 's_promo', title: 'Promo title', body: 'Promo body' }, 'Promo title'],
    [
      'image',
      {
        id: 's_img',
        title: 'Image title',
        body: 'Image body',
        image: 'https://example.com/i.png',
      },
      'Image title',
    ],
    ['fullscreen', { id: 's_full', title: 'Full title', body: 'Full body' }, 'Full title'],
    ['chat', { id: 's_chat', title: 'Chat title', body: 'Chat body' }, 'Chat title'],
    [
      'order',
      { id: 's_order', title: 'Order title', body: 'Order body', data: { order_id: '12345' } },
      'Order title',
    ],
  ] as Array<[string, Partial<NotifyPayload> & Record<string, unknown>, string]>)(
    'renders the %s style',
    async (style, overrides, expectedTitle) => {
      const { controller } = createController({ animation: { type: 'none' } });
      await renderHost(controller);
      await act(async () => {
        controller.requestDisplay(makePayload({ ...overrides, style: style as never }));
      });
      expect(screen.getByText(expectedTitle)).toBeTruthy();
      const message: NotificationManagerInAppMessage = controller.currentMessage!;
      expect(message.style).toBe(style);
      if (style === 'order') {
        expect(screen.getByText('Order #12345')).toBeTruthy();
      }
    },
  );

  test('custom renderMessage replaces built-in rendering and receives helpers', async () => {
    const { controller } = createController({ animation: { type: 'none' } });
    const renderMessage = jest.fn(
      ({ message, actions }: import('../src/inAppHost').NotificationManagerInAppRenderHelpers) => (
        <Text onPress={actions.dismiss}>Custom {message.payload.title}</Text>
      ),
    );
    await renderHost(controller, { renderMessage });
    await act(async () => {
      controller.requestDisplay(
        makePayload({ id: 'custom_ui', title: 'Customizable', body: 'x' }),
      );
    });
    expect(renderMessage).toHaveBeenCalled();
    expect(screen.getByText('Custom Customizable')).toBeTruthy();
    await fireEvent.press(screen.getByText('Custom Customizable'));
    expect(controller.currentMessage).toBeNull();
  });

  test('custom renderIcon is used for icon bubbles', async () => {
    const { controller } = createController({ animation: { type: 'none' } });
    await renderHost(controller, {
      renderIcon: (key) => <Text>{`icon:${key}`}</Text>,
    });
    await act(async () => {
      controller.requestDisplay(
        makePayload({ id: 'icon_ui', title: 'Icon', body: 'x', icon: 'success', style: 'card' }),
      );
    });
    expect(screen.getByText('icon:success')).toBeTruthy();
  });

  test('replaces the message when a new one becomes current', async () => {
    const { controller } = createController({
      animation: { type: 'none' },
      defaultDurationMs: 0,
    });
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(makePayload({ id: 'first', title: 'First', body: '1' }));
      controller.requestDisplay(makePayload({ id: 'second', title: 'Second', body: '2' }));
    });
    expect(screen.getByText('First')).toBeTruthy();
    await fireEvent.press(screen.getByText('First'));
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
  });

  test('promo message is modal: tapping the barrier dismisses when dismissible', async () => {
    const { controller } = createController({ animation: { type: 'none' } });
    await renderHost(controller);
    await act(async () => {
      controller.requestDisplay(
        makePayload({ id: 'promo_ui', title: 'Big Sale', body: 'Today', style: 'promo' }),
      );
    });
    await fireEvent.press(screen.getByLabelText('Close notification'));
    expect(controller.currentMessage).toBeNull();
  });
});
