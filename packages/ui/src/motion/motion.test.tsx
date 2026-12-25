import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { createRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { DisplayProvider } from '../display/display';
import { renderOn } from '../test-support/render';
import { FadeIn, Glide, lightTick, PopIn, PressScale, Rise, SlideIn, Travel, type RiseHandle } from './index';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));

/**
 * On a phone a move ends on the UI thread and the news reaches React later. `late` holds that news back, as a busy app
 * would; left undefined, it arrives at once.
 */
let mockLate: (() => void)[] | undefined;
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual<object>('react-native-worklets'),
  scheduleOnRN: (tell: () => void) => (mockLate === undefined ? tell() : void mockLate.push(tell)),
}));
const deliverLate = () => act(() => mockLate?.splice(0).forEach((tell) => tell()));

beforeEach(() => {
  mockLate = undefined;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

interface Pose {
  readonly opacity: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

interface DrawnStyle {
  readonly opacity?: number;
  readonly transform?: readonly Readonly<Record<string, number>>[];
}
/** The library types this helper for the web, where it does nothing; on native it reads the style of the last frame. */
const styleNow = getAnimatedStyle as unknown as (piece: unknown) => DrawnStyle;

/** Where a piece is drawn right now. */
function pose(): Pose {
  const { opacity = 1, transform = [] } = styleNow(screen.getByTestId('piece', { includeHiddenElements: true }));
  const { scale = 1, translateX = 0, translateY = 0 } = Object.assign({}, ...transform) as Record<string, number>;
  // Adding 0 turns -0, which is the same place, into 0.
  return { opacity, scale, x: translateX + 0, y: translateY + 0 };
}

const pass = (time: number) => act(() => jest.advanceTimersByTime(time));

/** Every pose over `time` ms, one frame at a time. */
async function posesOver(time: number): Promise<Pose[]> {
  const poses = [pose()];
  for (let spent = 0; spent < time; spent += 16) {
    await pass(16);
    poses.push(pose());
  }
  return poses;
}

const atRest: Pose = { opacity: 1, scale: 1, x: 0, y: 0 };
const pieces = {
  PopIn: (
    <PopIn testID="piece">
      <Text>hello</Text>
    </PopIn>
  ),
  SlideIn: (
    <SlideIn from="bottom" distance={40} testID="piece">
      <Text>hello</Text>
    </SlideIn>
  ),
  FadeIn: (
    <FadeIn testID="piece">
      <Text>hello</Text>
    </FadeIn>
  ),
} as const;

describe.each(Object.entries(pieces))('%s', (name, piece) => {
  it('arrives and ends at rest', async () => {
    await renderOn(piece, { reducedMotion: false });
    expect(pose().opacity).toBe(0);
    await pass(600);
    expect(pose()).toEqual(atRest);
  });

  it('only fades, in 150 ms, when motion is reduced', async () => {
    await renderOn(piece, { reducedMotion: true });
    const poses = await posesOver(176);
    for (const { scale, x, y } of poses) expect({ scale, x, y }).toEqual({ scale: 1, x: 0, y: 0 });
    expect(poses.at(0)?.opacity).toBe(0);
    expect(poses.at(-1)).toEqual(atRest);
  });

  it('ends at rest when motion is turned down half way', async () => {
    const at = (reducedMotion: boolean) => <DisplayProvider value={{ reducedMotion }}>{piece}</DisplayProvider>;
    const { rerender } = await render(at(false));
    await pass(80);
    await rerender(at(true));
    // The style follows on the next frame; from there on it only fades.
    await pass(16);
    const { scale, x, y } = pose();
    expect({ name, scale, x, y }).toEqual({ name, scale: 1, x: 0, y: 0 });
    await pass(200);
    expect(pose()).toEqual(atRest);
  });
});

describe('arriving', () => {
  it('pops a little past its size, then settles', async () => {
    await renderOn(pieces.PopIn, { reducedMotion: false });
    const scales = (await posesOver(400)).map(({ scale }) => scale);
    expect(scales[0]).toBeCloseTo(0.6);
    expect(Math.max(...scales)).toBeGreaterThan(1.01);
    expect(scales.at(-1)).toBe(1);
  });

  it.each([
    ['top', 0, -40],
    ['bottom', 0, 40],
    ['left', -40, 0],
    ['right', 40, 0],
  ] as const)('slides from the %s', async (from, x, y) => {
    await renderOn(
      <SlideIn from={from} distance={40} testID="piece">
        <Text>hello</Text>
      </SlideIn>,
      { reducedMotion: false },
    );
    expect(pose()).toMatchObject({ x, y });
  });

  it('waits its turn in a row', async () => {
    await renderOn(
      <PopIn delay={105} testID="piece">
        <Text>fourth</Text>
      </PopIn>,
      { reducedMotion: false },
    );
    await pass(96);
    expect(pose().opacity).toBe(0);
    await pass(400);
    expect(pose()).toEqual(atRest);
  });
});

describe('leaving', () => {
  const onGone = jest.fn();
  beforeEach(() => onGone.mockClear());

  function Switched() {
    const [show, setShow] = useState(true);
    return (
      <>
        <Pressable testID="switch" onPress={() => setShow((now) => !now)} />
        <SlideIn from="top" show={show} onGone={onGone} testID="piece">
          <Text>hello</Text>
        </SlideIn>
      </>
    );
  }
  const toggle = () => fireEvent.press(screen.getByTestId('switch'));

  it.each([false, true])('goes, says so once, and takes its children away (reduced: %s)', async (reducedMotion) => {
    await renderOn(<Switched />, { reducedMotion });
    await pass(600);
    await toggle();
    expect(screen.getByText('hello')).toBeOnTheScreen();
    await pass(600);
    expect(screen.queryByText('hello')).toBeNull();
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('stays when it is called back before it has gone', async () => {
    await renderOn(<Switched />, { reducedMotion: false });
    await pass(600);
    await toggle();
    await pass(100);
    await toggle();
    await pass(600);
    expect(pose()).toEqual(atRest);
    expect(onGone).not.toHaveBeenCalled();
  });

  it('is not told it has gone when it is shown again before the news arrives', async () => {
    mockLate = [];
    await renderOn(<Switched />, { reducedMotion: false });
    await pass(600);
    await toggle();
    await pass(600);
    expect(mockLate).toHaveLength(1);
    await toggle();
    await deliverLate();
    expect(onGone).not.toHaveBeenCalled();
    expect(screen.getByText('hello')).toBeOnTheScreen();
  });

  it.each([false, true])(
    'is in its place at once when it was already there, and still leaves (reduced: %s)',
    async (reducedMotion) => {
      const at = (show: boolean) => (
        <DisplayProvider value={{ reducedMotion }}>
          <PopIn arrives={false} show={show} onGone={onGone} testID="piece">
            <Text>hello</Text>
          </PopIn>
        </DisplayProvider>
      );
      const { rerender } = await render(at(true));
      for (const now of await posesOver(48)) expect(now).toEqual(atRest);
      await rerender(at(false));
      await pass(600);
      expect(screen.queryByText('hello')).toBeNull();
      expect(onGone).toHaveBeenCalledTimes(1);
    },
  );

  it('draws nothing while it has not been shown yet', async () => {
    await renderOn(
      <PopIn show={false}>
        <Text>hello</Text>
      </PopIn>,
    );
    expect(screen.queryByText('hello')).toBeNull();
  });
});

describe('PressScale', () => {
  const press = jest.fn();
  beforeEach(() => press.mockClear());
  const control = (row: boolean) => (
    <PressScale row={row} testID="piece" accessibilityRole="button" onPress={press}>
      <Text>Send</Text>
    </PressScale>
  );

  it.each([
    [false, 0.92],
    [true, 0.97],
  ])('shrinks under the finger and comes back (row: %s)', async (row, scale) => {
    await renderOn(control(row), { reducedMotion: false });
    const button = screen.getByTestId('piece');
    await fireEvent(button, 'pressIn');
    await pass(160);
    expect(pose().scale).toBeCloseTo(scale);
    await fireEvent(button, 'pressOut');
    await pass(160);
    expect(pose()).toEqual(atRest);
  });

  it('dims and keeps its size when motion is reduced', async () => {
    await renderOn(control(false), { reducedMotion: true });
    await fireEvent(screen.getByTestId('piece'), 'pressIn');
    await pass(200);
    expect(pose().scale).toBe(1);
    expect(pose().opacity).toBeLessThan(1);
  });

  it('is still a button', async () => {
    await renderOn(control(false));
    await fireEvent.press(screen.getByRole('button'));
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe('Travel', () => {
  const arrive = jest.fn();
  beforeEach(() => arrive.mockClear());
  const trip = (
    <Travel from={{ x: 20, y: 300, size: 44 }} to={{ x: 180, y: 60, size: 22 }} onArrive={arrive} testID="piece">
      <Text>R</Text>
    </Travel>
  );

  it('goes from one place and size to the other on an arc, and arrives once', async () => {
    await renderOn(trip, { reducedMotion: false });
    expect(pose()).toMatchObject({ x: 20, y: 300, scale: 2 });
    const poses = await posesOver(700);
    // Above the straight line between the two places: that is the arc.
    const lifted = poses.filter(({ x, y }) => y < 300 - ((x - 20) / 160) * 240 - 10);
    expect(lifted.length).toBeGreaterThan(5);
    expect(poses.at(-1)).toEqual({ opacity: 1, x: 180, y: 60, scale: 1 });
    expect(arrive).toHaveBeenCalledTimes(1);
  });

  const to = (y: number) => (
    <Travel from={{ x: 20, y: 300, size: 44 }} to={{ x: 180, y, size: 22 }} onArrive={arrive} testID="piece">
      <Text>R</Text>
    </Travel>
  );

  it('arrives on time when its place shifts a little on the way', async () => {
    const { rerender } = await renderOn(to(60), { reducedMotion: false });
    for (const y of [64, 68, 72, 76]) {
      await pass(120);
      await rerender(<DisplayProvider value={{ reducedMotion: false }}>{to(y)}</DisplayProvider>);
    }
    await pass(120);
    expect(pose()).toMatchObject({ x: 180, y: 76 });
    expect(arrive).toHaveBeenCalledTimes(1);
  });

  it('arrives once, even when motion is turned down after it landed', async () => {
    const at = (reducedMotion: boolean) => <DisplayProvider value={{ reducedMotion }}>{trip}</DisplayProvider>;
    const { rerender } = await render(at(false));
    await pass(700);
    await rerender(at(true));
    await pass(300);
    expect(arrive).toHaveBeenCalledTimes(1);
  });

  it('says nothing after it was taken away', async () => {
    mockLate = [];
    const { unmount } = await renderOn(trip, { reducedMotion: false });
    await pass(700);
    await unmount();
    await deliverLate();
    expect(arrive).not.toHaveBeenCalled();
  });

  it('appears at the end when motion is reduced', async () => {
    await renderOn(trip, { reducedMotion: true });
    for (const { x, y, scale } of await posesOver(176)) expect({ x, y, scale }).toEqual({ x: 180, y: 60, scale: 1 });
    expect(arrive).toHaveBeenCalledTimes(1);
  });

  it('is decoration: nothing to read and nothing to tap', async () => {
    await renderOn(trip);
    expect(screen.getByTestId('piece', { includeHiddenElements: true })).toHaveProp('pointerEvents', 'none');
    expect(screen.queryByText('R')).toBeNull();
  });
});

describe('Rise', () => {
  const list = async (reducedMotion: boolean) => {
    const handle = createRef<RiseHandle>();
    await renderOn(
      <Rise ref={handle} testID="piece">
        <Text>the chat</Text>
      </Rise>,
      { reducedMotion },
    );
    return (distance: number) => act(() => handle.current?.makeRoom(distance));
  };

  it('starts as far down as the new message is tall, and glides up to its place', async () => {
    const makeRoom = await list(false);
    expect(pose().y).toBe(0);
    await makeRoom(48);
    const heights = (await posesOver(480)).map(({ y }) => y);
    expect(Math.max(...heights)).toBeGreaterThan(36);
    expect(Math.max(...heights)).toBeLessThanOrEqual(48);
    expect(heights.at(-1)).toBe(0);
  });

  it('adds a second message to the way still to go', async () => {
    const makeRoom = await list(false);
    await makeRoom(48);
    await pass(32);
    const before = pose().y;
    await makeRoom(48);
    await pass(16);
    expect(pose().y).toBeGreaterThan(before);
    await pass(600);
    expect(pose().y).toBe(0);
  });

  it('does not move when motion is reduced', async () => {
    const makeRoom = await list(true);
    await makeRoom(48);
    for (const { y } of await posesOver(200)) expect(y).toBe(0);
  });
});

describe('lightTick', () => {
  const impact = jest.mocked(Haptics.impactAsync);

  it('is the light tick of the phone', () => {
    impact.mockResolvedValueOnce(undefined);
    lightTick();
    expect(impact).toHaveBeenCalledWith('light');
  });

  it('is silent on a phone that has no haptics', async () => {
    impact.mockRejectedValueOnce(new Error('unavailable'));
    expect(() => lightTick()).not.toThrow();
    await Promise.resolve();
  });
});

it('keeps a faded piece faded', async () => {
  await renderOn(
    <PressScale testID="piece" style={{ opacity: 0.45 }}>
      <Text>Lock it in</Text>
    </PressScale>,
    { reducedMotion: false },
  );
  expect(pose().opacity).toBeCloseTo(0.45);
  await screen.rerender(
    <PopIn testID="piece" style={{ opacity: 0.6 }}>
      <Text>Waiting to send</Text>
    </PopIn>,
  );
  await pass(600);
  expect(pose().opacity).toBeCloseTo(0.6);
});

it('keeps a piece its own style', async () => {
  await renderOn(
    <PopIn testID="piece" style={{ marginTop: 7 }}>
      <Text>hello</Text>
    </PopIn>,
  );
  expect(StyleSheet.flatten(screen.getByTestId('piece').props.style as never)).toMatchObject({ marginTop: 7 });
});

describe('Glide', () => {
  const at = (x: number, size: number, reducedMotion = false) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion }}>
      <Glide testID="piece" at={{ x, y: 20, size }}>
        <Text>A world</Text>
      </Glide>
    </DisplayProvider>
  );

  it('is in its place from the start, and goes to a new place and size without starting over', async () => {
    const view = await render(at(0, 28));
    expect(pose()).toEqual({ opacity: 1, scale: 1, x: 0, y: 20 });
    await view.rerender(at(60, 56));
    const poses = await posesOver(600);
    expect(poses[0]!.x).toBeLessThan(20);
    expect(poses.some(({ x }) => x > 5 && x < 55)).toBe(true);
    expect(poses.at(-1)).toEqual({ opacity: 1, scale: 1, x: 60, y: 20 });
  });

  it('is there at once under reduced motion', async () => {
    const view = await render(at(0, 28, true));
    await view.rerender(at(60, 56, true));
    await pass(32);
    expect(pose()).toEqual({ opacity: 1, scale: 1, x: 60, y: 20 });
  });
});
