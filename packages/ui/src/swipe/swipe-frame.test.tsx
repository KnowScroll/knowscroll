import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { DisplayProvider } from '../display/display';
import { useSwipeActions } from './swipe-actions';
import { SwipeArea, SwipeFrame } from './swipe-frame';
import type { SwipeFrameProps, SwipeHandle } from './swipe-frame.types';
import { waysOf } from './ways';

/** The Android side, without a phone: labelled touch events go in, moves come out. */
const ways = waysOf({ on: 'reel', before: 'topic-before', parts: { next: 'Part 2', previous: undefined } });

type Touch = readonly [x: number, y: number, at: number];

function eventOf([pageX, pageY, timestamp]: Touch, fingers = 1) {
  const touch = {
    touchActive: true,
    startPageX: 180,
    startPageY: 350,
    startTimeStamp: 0,
    currentPageX: pageX,
    currentPageY: pageY,
    currentTimeStamp: timestamp,
    previousPageX: pageX,
    previousPageY: pageY,
    previousTimeStamp: timestamp,
  };
  return {
    nativeEvent: { pageX, pageY, timestamp, touches: Array.from({ length: fingers }, () => ({})) },
    touchHistory: {
      touchBank: [touch],
      numberActiveTouches: fingers,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: timestamp,
    },
  };
}

interface Responder {
  readonly onStartShouldSetResponderCapture: (event: object) => boolean;
  readonly onMoveShouldSetResponderCapture: (event: object) => boolean;
  readonly onMoveShouldSetResponder: (event: object) => boolean;
  readonly onResponderGrant: (event: object) => void;
  readonly onResponderMove: (event: object) => void;
  readonly onResponderRelease: (event: object) => void;
}

async function setup(props: Partial<SwipeFrameProps> = {}) {
  const onMove = jest.fn();
  const handle = createRef<SwipeHandle>();
  await render(
    <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
      <SwipeFrame ways={ways} onMove={onMove} itemKey="one" enabled testID="frame" ref={handle} {...props}>
        <SwipeArea>
          <View testID="inside">
            <Text>Picture</Text>
          </View>
        </SwipeArea>
      </SwipeFrame>
    </DisplayProvider>,
  );
  await fireEvent(screen.getByTestId('frame'), 'layout', { nativeEvent: { layout: { width: 360, height: 692 } } });
  const responder = screen.getByTestId('frame').props as Responder;
  /** Whether the frame took the finger. */
  const swipe = async (touches: readonly Touch[], fingers = 1): Promise<boolean> => {
    let taken = false;
    await act(() => {
      responder.onStartShouldSetResponderCapture(eventOf([180, 350, 0]));
      for (const touch of touches) {
        const event = eventOf(touch, fingers);
        if (taken) responder.onResponderMove(event);
        else {
          responder.onMoveShouldSetResponderCapture(event);
          taken = responder.onMoveShouldSetResponder(event);
          if (taken) responder.onResponderGrant(event);
        }
      }
      const last = touches.at(-1);
      if (taken && last !== undefined) responder.onResponderRelease(eventOf([last[0], last[1], last[2] + 10], 0));
    });
    return taken;
  };
  return { onMove, handle, swipe };
}

test('a swipe up asks for something new, once', async () => {
  const { swipe, onMove } = await setup();
  expect(
    await swipe([
      [180, 320, 20],
      [180, 250, 60],
    ]),
  ).toBe(true);
  expect(onMove.mock.calls).toEqual([['next-topic']]);
});

test('a tap and two fingers stay with what is under them', async () => {
  const { swipe, onMove } = await setup();
  expect(await swipe([[182, 347, 30]])).toBe(false);
  expect(await swipe([[180, 250, 60]], 2)).toBe(false);
  expect(onMove).not.toHaveBeenCalled();
});

test('a page keeps up and down for itself, and gives sideways', async () => {
  const { swipe, onMove } = await setup({ holdsPage: true });
  expect(await swipe([[180, 200, 60]])).toBe(false);
  expect(
    await swipe([
      [150, 350, 20],
      [80, 350, 60],
    ]),
  ).toBe(true);
  expect(onMove.mock.calls).toEqual([['next-part']]);
});

test('without a finger the same move goes the same way, and a direction that leads nowhere says so', async () => {
  const { handle, onMove } = await setup();
  await act(() => handle.current?.go('down'));
  expect(onMove.mock.calls).toEqual([['topic-before']]);
  await act(() => handle.current?.go('right'));
  expect(onMove).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('swipe-edge')).toHaveTextContent('This is where it starts');
});

test('TalkBack has every direction that leads somewhere as an action', async () => {
  const onMove = jest.fn();
  function Toggle() {
    return <View testID="toggle" {...useSwipeActions()} />;
  }
  await render(
    <SwipeFrame ways={ways} onMove={onMove} itemKey="one" enabled>
      <Toggle />
    </SwipeFrame>,
  );
  const toggle = screen.getByTestId('toggle');
  expect(toggle).toHaveProp('accessibilityActions', [
    { name: 'up', label: 'Something new' },
    { name: 'down', label: 'The one before' },
    { name: 'left', label: 'Part 2' },
  ]);
  await fireEvent(toggle, 'accessibilityAction', { nativeEvent: { actionName: 'left' } });
  expect(onMove.mock.calls).toEqual([['next-part']]);
});
