import { act, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '../../display/display';
import { frameOf } from './frame';
import { createMotion, type Motion } from './motion';
import { pageOf, scrolledAt } from './page';
import { ShareSlider } from './share-slider';

/** One finger that went down at 100, 300, as the touch events of a phone tell it. */
const touch = (x: number, y: number, at: number, before = { x: 100, y: 300 }) => ({
  nativeEvent: { locationX: x, pageX: x, pageY: y, timestamp: at, touches: [{}] },
  touchHistory: {
    touchBank: [
      {
        touchActive: true,
        startPageX: 100,
        startPageY: 300,
        startTimeStamp: 0,
        currentPageX: x,
        currentPageY: y,
        currentTimeStamp: at,
        previousPageX: before.x,
        previousPageY: before.y,
        previousTimeStamp: at - 16,
      },
    ],
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: at,
  },
});

type Handler = (event: object) => unknown;
type Handlers = Readonly<Record<string, Handler>>;

const pair = { from: { label: '1801', words: '1801, 17%' }, to: { label: '1891', words: '1891, 54%' } };

async function draw(motion: Motion) {
  await render(
    <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
      <ShareSlider pair={pair} index={0} frame={frameOf(360, 692)} motion={motion} />
    </DisplayProvider>,
  );
  const slider = screen.getByTestId('story-share', { includeHiddenElements: true });
  return { tap: slider.props as Handlers, pull: slider.parent!.props as Handlers };
}

async function setup() {
  const share = {
    holdShare: jest.fn(),
    moveShare: jest.fn<void, [by: number]>(),
    dropShare: jest.fn(),
    sendShare: jest.fn(),
  };
  return { share, ...(await draw({ ...createMotion(300), ...share })) };
}

it('sends the knob to the end that a tap is nearer to, and the page may still take that finger to scroll', async () => {
  const { share, tap } = await setup();
  expect(tap.onStartShouldSetResponder?.(touch(300, 300, 0))).toBe(true);
  // Without a grant that says so React Native leaves the scrolling of the page alone.
  expect(tap.onResponderGrant).toBeUndefined();
  expect(tap.onResponderTerminationRequest?.(touch(300, 320, 16))).toBe(true);
  tap.onResponderRelease?.(touch(300, 300, 40));
  tap.onResponderRelease?.(touch(20, 300, 90));
  expect(share.sendShare.mock.calls).toEqual([[1], [0]]);
});

it('says where a tap was in the whole slider, so its labels take no touch', async () => {
  await setup();
  for (const label of ['1801', '1891'])
    expect(screen.getByText(label, { includeHiddenElements: true }).parent!.props.pointerEvents).toBe('none');
});

it('takes the finger only when it goes sideways, and then keeps it from the page', async () => {
  const { share, pull } = await setup();
  const asked = (x: number, y: number) => {
    pull.onStartShouldSetResponderCapture?.(touch(100, 300, 0));
    pull.onMoveShouldSetResponderCapture?.(touch(x, y, 16));
    return pull.onMoveShouldSetResponder?.(touch(x, y, 16));
  };
  expect(asked(104, 330)).toBe(false);
  expect(asked(104, 300)).toBe(false);
  expect(asked(112, 303)).toBe(true);
  await act(() => {
    expect(pull.onResponderGrant?.(touch(112, 303, 16))).toBe(true);
    expect(pull.onResponderTerminationRequest?.(touch(112, 303, 16))).toBe(false);
    pull.onResponderMove?.(touch(152, 303, 32, { x: 112, y: 303 }));
    pull.onResponderRelease?.(touch(152, 303, 48));
  });
  expect([share.holdShare, share.dropShare, share.sendShare].map((each) => each.mock.calls.length)).toEqual([1, 1, 0]);
  expect(share.moveShare.mock.calls.at(-1)?.[0]).toBeGreaterThan(0);
});

it('moves the picture for a reader who wants stills, who has no clock: by a tap, a pull and the gestures of a screen reader', async () => {
  const motion = createMotion(300);
  const shape = { height: 692, unit: 360 / 412, beside: false, safeBottom: 0, peek: 0 };
  const page = pageOf([{ kind: 'told', height: 114, shares: true, card: 0 }], shape);
  motion.lay(page, shape, new Set([0]));
  motion.scrolled(scrolledAt(page, 1));
  motion.settle();
  let shown = -1;
  motion.follow(({ share }) => (shown = share));
  const { tap, pull } = await draw(motion);
  expect(shown).toBe(1);
  await act(() => {
    tap.onResponderRelease?.(touch(20, 300, 40));
  });
  expect(shown).toBe(0);
  await act(() => {
    pull.onStartShouldSetResponderCapture?.(touch(100, 300, 0));
    pull.onResponderGrant?.(touch(112, 300, 16));
    pull.onResponderMove?.(touch(240, 300, 32, { x: 112, y: 300 }));
  });
  expect(shown).toBeGreaterThan(0.5);
  expect(shown).toBeLessThan(1);
  await act(() => {
    pull.onResponderRelease?.(touch(240, 300, 48));
  });
  expect(shown).toBe(1);
  await act(() => {
    tap.onAccessibilityAction?.({ nativeEvent: { actionName: 'decrement' } });
  });
  expect(shown).toBe(0);
});
