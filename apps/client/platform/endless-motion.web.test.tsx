import { act, type ReactNode } from 'react';
import { Easing } from 'react-native';
import type { RoomMotion } from '@knowscroll/contracts';
import { BAND_MOTION } from '../features/rooms/identity/band-motion';
import { EndlessMotion } from './endless-motion';
import type { LoopMotion, LoopPace } from './loop-motion';

// ReactDOM is already an app dependency. This narrow test-only facade avoids adding a types dependency.
const { createRoot } = jest.requireActual<{
  createRoot: (container: HTMLElement) => { render: (children: ReactNode) => void; unmount: () => void };
}>('react-dom/client');
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The curves of the native loop. */
const PHONE: Record<LoopPace, (t: number) => number> = {
  slows: (t) => 1 - (1 - t) ** 2,
  sways: Easing.inOut((t) => Easing.sin(t)),
};
const expected: Record<RoomMotion, { duration: number; keyframes: Keyframe[] }> = {
  twinkle: {
    duration: 6000,
    keyframes: [
      { offset: 0, opacity: 1 },
      { offset: 0.5, opacity: 0.45 },
      { offset: 1, opacity: 1 },
    ],
  },
  draw: {
    duration: 8000,
    keyframes: [
      { offset: 0, opacity: 0.15, transform: 'translateX(-24px)' },
      { offset: 0.3, opacity: 1, transform: 'translateX(0px)' },
      { offset: 1, opacity: 1, transform: 'translateX(0px)' },
    ],
  },
  blink: {
    duration: 3000,
    keyframes: [
      { offset: 0, opacity: 1 },
      { offset: 0.4, opacity: 1 },
      { offset: 0.5, opacity: 0.25 },
      { offset: 0.6, opacity: 1 },
      { offset: 1, opacity: 1 },
    ],
  },
  pan: {
    duration: 20000,
    keyframes: [
      { offset: 0, transform: 'translateX(0px)' },
      { offset: 0.5, transform: 'translateX(-14px)' },
      { offset: 1, transform: 'translateX(0px)' },
    ],
  },
  rise: {
    duration: 6000,
    keyframes: [
      { offset: 0, opacity: 0, transform: 'translateY(8px)' },
      { offset: 0.2, opacity: 1 },
      { offset: 0.8, opacity: 1 },
      { offset: 1, opacity: 0, transform: 'translateY(-8px)' },
    ],
  },
  ripple: {
    duration: 5000,
    keyframes: [
      { offset: 0, opacity: 1, transform: 'scale(1)' },
      { offset: 1, opacity: 0.4, transform: 'scale(1.1)' },
    ],
  },
};

describe('an endless motion in a browser', () => {
  const animation = { play: jest.fn(), pause: jest.fn(), cancel: jest.fn() };
  const animate = jest.fn((_keyframes: Keyframe[], _timing: KeyframeAnimationOptions) => animation);
  const disconnect = jest.fn();
  let seen: (isIntersecting: boolean) => void;
  let container: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const draw = (motion: LoopMotion, still = false) =>
    act(() => root.render(<EndlessMotion motion={motion} still={still} style={{ opacity: 0.5 }} />));

  beforeEach(() => {
    jest.clearAllMocks();
    // jsdom has neither: the test says itself what is in sight.
    Object.assign(HTMLElement.prototype, { animate });
    Object.assign(globalThis, {
      IntersectionObserver: class {
        constructor(tell: (changes: { isIntersecting: boolean }[]) => void) {
          seen = (isIntersecting) => tell([{ isIntersecting }]);
        }
        observe = () => undefined;
        disconnect = disconnect;
      },
    });
    container = document.createElement('div');
    root = createRoot(container);
  });

  it.each(Object.keys(expected) as RoomMotion[])('is handed to the browser whole: %s', (motion) => {
    draw(BAND_MOTION[motion]);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith(expected[motion].keyframes, {
      duration: expected[motion].duration,
      easing: expect.stringContaining('cubic-bezier(') as string,
      iterations: Infinity,
    });
  });

  it.each(Object.keys(PHONE) as LoopPace[])('%s as on a phone', (pace) => {
    draw({ ...BAND_MOTION.pan, pace });
    const curve = String(animate.mock.calls[0]?.[1].easing).match(/[\d.]+/g) ?? [];
    const [x1 = NaN, y1 = NaN, x2 = NaN, y2 = NaN] = curve.map(Number);
    const browser = Easing.bezier(x1, y1, x2, y2);
    for (let t = 0; t <= 1; t += 0.01) expect(Math.abs(browser(t) - PHONE[pace](t))).toBeLessThan(0.0005);
  });

  it('starts anew when it is given another motion', () => {
    draw(BAND_MOTION.pan);
    draw(BAND_MOTION.blink);
    expect(animation.cancel).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenLastCalledWith(expected.blink.keyframes, expect.objectContaining({ duration: 3000 }));
  });

  it('is a still picture in a browser that cannot animate', () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    draw(BAND_MOTION.pan);
    expect(container.firstElementChild).not.toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it('runs, and ends, in a browser that cannot tell what is in sight', () => {
    Reflect.deleteProperty(globalThis, 'IntersectionObserver');
    draw(BAND_MOTION.pan);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animation.pause).not.toHaveBeenCalled();
    act(() => root.unmount());
    expect(animation.cancel).toHaveBeenCalledTimes(1);
  });

  it('waits while it is out of sight and goes on when it is seen again', () => {
    draw(BAND_MOTION.pan);
    seen(false);
    expect(animation.pause).toHaveBeenCalledTimes(1);
    expect(animation.play).not.toHaveBeenCalled();
    seen(true);
    expect(animation.play).toHaveBeenCalledTimes(1);
  });

  it('does not start under reduced motion, and ends when that is switched on', () => {
    draw(BAND_MOTION.pan, true);
    expect(animate).not.toHaveBeenCalled();
    draw(BAND_MOTION.pan);
    expect(animate).toHaveBeenCalledTimes(1);
    draw(BAND_MOTION.pan, true);
    expect(animation.cancel).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('ends when it leaves the screen', () => {
    draw(BAND_MOTION.pan);
    act(() => root.unmount());
    expect(animation.cancel).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
