import { act, type ReactNode } from 'react';
import { Easing } from 'react-native';
import { BAND_MOTION } from '../features/rooms/identity/band-motion';
import { EndlessMotion } from './endless-motion';
import type { LoopMotion, LoopPace } from './loop-motion';

// ReactDOM is already an app dependency. This narrow test-only facade avoids adding a types dependency.
const { createRoot } = jest.requireActual<{
  createRoot: (container: HTMLElement) => { render: (children: ReactNode) => void; unmount: () => void };
}>('react-dom/client');
// The UI barrel loads the SVG adapter, whose numeric asset lookup is absent in web Jest. This test draws no image.
jest.mock('@react-native/assets-registry/registry', () => ({ getAssetByID: () => undefined }), { virtual: true });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The curves of the native loop. */
const PHONE: Record<LoopPace, (t: number) => number> = {
  slows: (t) => 1 - (1 - t) ** 2,
  sways: Easing.inOut((t) => Easing.sin(t)),
};

/** The page's clock, in milliseconds. */
let now = 0;

/** As much of the browser's animation as a loop needs: it follows the page's clock from its start time, or it is held. */
class FakeAnimation {
  private start: number | null = now;
  private held = 0;
  readonly cancel = jest.fn(() => {
    this.start = null;
    this.held = 0;
  });
  get running() {
    return this.start !== null;
  }
  get currentTime() {
    return this.start === null ? this.held : now - this.start;
  }
  set startTime(start: number | null) {
    this.start = start;
  }
  pause() {
    this.held = this.currentTime;
    this.start = null;
  }
}

/** jsdom lays nothing out: the test says itself what is in sight. What was watched once can still get a late report. */
const watchers: { tell: (changes: object[]) => void; watched: Set<Element>; everWatched: Set<Element> }[] = [];
class FakeObserver {
  private readonly own;
  constructor(tell: (changes: object[]) => void) {
    this.own = { tell, watched: new Set<Element>(), everWatched: new Set<Element>() };
    watchers.push(this.own);
  }
  observe(target: Element) {
    this.own.watched.add(target);
    this.own.everWatched.add(target);
  }
  unobserve(target: Element) {
    this.own.watched.delete(target);
  }
}
const isWatched = (target: Element) => watchers.some(({ watched }) => watched.has(target));
const report = (target: Element, isIntersecting: boolean) => {
  for (const { tell, everWatched } of watchers) if (everWatched.has(target)) tell([{ target, isIntersecting }]);
};

describe('an endless motion in a browser', () => {
  let animations: FakeAnimation[];
  const animate = jest.fn((_keyframes: Keyframe[], _timing: KeyframeAnimationOptions) => {
    const animation = new FakeAnimation();
    animations.push(animation);
    return animation;
  });
  let container: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const draw = (motion: LoopMotion, still = false) =>
    act(() => root.render(<EndlessMotion motion={motion} still={still} style={{ opacity: 0.5 }} />));
  const only = () => {
    expect(animations).toHaveLength(1);
    return animations[0]!;
  };

  beforeEach(() => {
    animate.mockClear();
    animations = [];
    now = 1000;
    Object.assign(HTMLElement.prototype, { animate });
    Object.assign(globalThis, { IntersectionObserver: FakeObserver });
    Object.assign(document, {
      timeline: {
        get currentTime() {
          return now;
        },
      },
    });
    container = document.createElement('div');
    root = createRoot(container);
  });

  it('is handed to the browser whole, and each point says only what it changes', () => {
    draw({
      duration: 6000,
      pace: 'sways',
      frames: [
        { at: 0, opacity: 0, translateX: -24, translateY: 8 },
        { at: 0.2, opacity: 1 },
        { at: 1, translateY: -8, scale: 1.1 },
      ],
    });
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith(
      [
        { offset: 0, opacity: 0, transform: 'translateX(-24px) translateY(8px)' },
        { offset: 0.2, opacity: 1 },
        { offset: 1, transform: 'translateY(-8px) scale(1.1)' },
      ],
      { duration: 6000, easing: expect.stringContaining('cubic-bezier(') as string, iterations: Infinity },
    );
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
    expect(animations.map(({ running }) => running)).toEqual([false, true]);
    expect(animate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ duration: BAND_MOTION.blink.duration }),
    );
  });

  it('is a still picture in a browser that cannot animate', () => {
    Reflect.deleteProperty(document, 'timeline');
    draw(BAND_MOTION.pan);
    expect(container.firstElementChild).not.toBeNull();
    expect(animations).toEqual([]);
  });

  it('runs, and ends, in a browser that cannot tell what is in sight', () => {
    Reflect.deleteProperty(globalThis, 'IntersectionObserver');
    draw(BAND_MOTION.pan);
    expect(only().running).toBe(true);
    act(() => root.unmount());
    expect(only().cancel).toHaveBeenCalledTimes(1);
  });

  it('is watched by its parent, which stands still, and not by what moves', () => {
    draw(BAND_MOTION.rise);
    expect(isWatched(container)).toBe(true);
    expect(isWatched(container.firstElementChild!)).toBe(false);
  });

  it('rests out of sight and is in step with its twin when it is seen again', () => {
    act(() =>
      root.render(
        ['one', 'two'].map((name) => (
          <section key={name}>
            <EndlessMotion motion={BAND_MOTION.blink} still={false} style={undefined} />
          </section>
        )),
      ),
    );
    const [one, two] = animations as [FakeAnimation, FakeAnimation];
    const places = [...container.children];
    // Both the section and what is in it, so the report arrives whichever of them is watched.
    const sees = (inSight: boolean) =>
      [places[0]!, places[0]!.firstElementChild!].forEach((target) => report(target, inSight));
    report(places[1]!, true);
    sees(true);
    now += 400;
    sees(false);
    expect(one.running).toBe(false);
    now += BAND_MOTION.blink.duration / 2;
    sees(true);
    expect(one.running).toBe(true);
    now += 100;
    expect(one.currentTime).toBe(two.currentTime);
  });

  it('does not start under reduced motion, and ends when that is switched on', () => {
    draw(BAND_MOTION.pan, true);
    expect(animations).toEqual([]);
    draw(BAND_MOTION.pan);
    expect(only().running).toBe(true);
    draw(BAND_MOTION.pan, true);
    expect(only().cancel).toHaveBeenCalledTimes(1);
    expect(isWatched(container)).toBe(false);
  });

  it.each([
    ['it leaves the screen', () => act(() => root.unmount())],
    ['reduced motion is switched on', () => draw(BAND_MOTION.pan, true)],
  ])('has ended for good when %s, also if a report of what is in sight comes late', (_when, ends) => {
    draw(BAND_MOTION.pan);
    const moved = container.firstElementChild!;
    ends();
    report(container, true);
    report(moved, true);
    expect(only().running).toBe(false);
    expect(only().cancel).toHaveBeenCalledTimes(1);
  });
});
