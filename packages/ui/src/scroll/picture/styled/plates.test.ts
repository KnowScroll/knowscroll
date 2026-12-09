import { act, renderHook } from '@testing-library/react-native';
import type { Picture } from '@knowscroll/scroll-model';
import {
  forgetPlates,
  plateKey,
  plateOf,
  plateScale,
  provisionalHeight,
  rememberPlate,
  usePlatesVersion,
} from './plates';

const flow = (id: string, steps: number, caption?: string): Picture => ({
  id,
  kind: 'flow',
  title: 'A flow',
  ...(caption === undefined ? {} : { caption }),
  steps: Array.from({ length: steps }, (_, i) => ({ id: `s${i}`, label: `Step ${i}` })),
});
const cycle = (id: string, items: number): Picture => ({
  id,
  kind: 'cycle',
  title: 'A cycle',
  items: Array.from({ length: items }, (_, i) => ({ id: `c${i}`, label: `Item ${i}` })),
});

describe('the height of a styled figure (plateScale)', () => {
  it('takes the drawing at the width it has: the plate is 360 units wide and as tall as the drawing chose', () => {
    // a 390 px phone: 346 px inside the plate's border
    expect(plateScale(300, 346, 1000)).toBeCloseTo(346 / 360, 5);
    expect(Math.round(300 * plateScale(300, 346, 1000))).toBe(288);
    expect(Math.round(220 * plateScale(220, 346, 1000))).toBe(211);
    expect(Math.round(360 * plateScale(360, 346, 1000))).toBe(346);
  });

  it('is never taller than the room: the drawing is shown smaller, not cut', () => {
    expect(300 * plateScale(300, 346, 250)).toBeCloseTo(250, 5);
    expect(plateScale(360, 346, 280)).toBeCloseTo(280 / 360, 5);
  });

  it('never enlarges a drawing past one and a half times its own size, however wide the plate or tall the room', () => {
    expect(plateScale(300, 1000, 5000)).toBe(1.5);
    expect(plateScale(220, 680, Number.POSITIVE_INFINITY)).toBe(1.5);
    expect(plateScale(220, 500, Number.POSITIVE_INFINITY)).toBeCloseTo(500 / 360, 5);
  });

  it('gives a drawing at the reading measure its natural height: 680 px wide is held to 1.5 times, a held plate beside the beats 1.26', () => {
    expect(Math.round(309 * plateScale(309, 680, 700))).toBe(464);
    expect(Math.round(309 * plateScale(309, 454, 700))).toBe(390);
  });

  it('does not depend on the state: the height is a property of the drawing, so a held figure never changes height', () => {
    // one drawing is built for every state a picture goes through; the scale takes only the plate's height, width and room
    const heights = [0, 1, 2, 3].map(() => 300 * plateScale(300, 346, 339));
    expect(new Set(heights).size).toBe(1);
  });
});

describe('what the engine remembers of a plate', () => {
  beforeEach(() => forgetPlates());

  it('names a plate by the picture, not its id (ids are only unique inside a document), the style and the text size', () => {
    const a = flow('p', 3);
    const same = flow('p', 3);
    const otherSteps = flow('p', 4);
    const otherId = flow('q', 3);
    expect(plateKey(a, 'ink', 1)).toBe(plateKey(same, 'ink', 1));
    expect(plateKey(a, 'ink', 1)).not.toBe(plateKey(otherSteps, 'ink', 1));
    expect(plateKey(a, 'ink', 1)).not.toBe(plateKey(otherId, 'ink', 1));
    expect(plateKey(a, 'ink', 1)).not.toBe(plateKey(a, 'sketch', 1));
    expect(plateKey(a, 'ink', 1)).not.toBe(plateKey(a, 'ink', 1.5));
  });

  it('remembers a drawn plate, and that a picture could not be drawn', () => {
    const picture = flow('p', 3, 'Words');
    const key = plateKey(picture, 'ink', 1);
    expect(plateOf(key)).toBeUndefined();
    rememberPlate(key, { drawn: true, height: 261, needScale: 0.83, caption: 'Words' });
    expect(plateOf(key)).toEqual({ drawn: true, height: 261, needScale: 0.83, caption: 'Words' });
    rememberPlate(key, { drawn: false });
    expect(plateOf(key)).toEqual({ drawn: false });
  });

  it('tells a reader only when a plate changes, so one that has been drawn again costs no render', async () => {
    const picture = flow('p', 3);
    const key = plateKey(picture, 'ink', 1);
    const { result } = await renderHook(() => usePlatesVersion());
    const start = result.current;
    await act(() => rememberPlate(key, { drawn: true, height: 220, needScale: 0.8, caption: undefined }));
    const learned = result.current;
    expect(learned).toBeGreaterThan(start);
    await act(() => rememberPlate(key, { drawn: true, height: 220, needScale: 0.8, caption: undefined }));
    expect(result.current).toBe(learned);
    await act(() => rememberPlate(key, { drawn: true, height: 241, needScale: 0.8, caption: undefined }));
    expect(result.current).toBeGreaterThan(learned);
  });

  it('forgets the oldest plates when a session has seen very many', () => {
    const first = plateKey(flow('first', 3), 'ink', 1);
    rememberPlate(first, { drawn: false });
    for (let i = 0; i < 300; i += 1) rememberPlate(plateKey(flow(`p${i}`, 3), 'ink', 1), { drawn: false });
    expect(plateOf(first)).toBeUndefined();
    expect(plateOf(plateKey(flow('p299', 3), 'ink', 1))).toEqual({ drawn: false });
  });
});

describe("a first guess at a drawing's height", () => {
  it('follows what the kinds choose: a ring of up to four items is 330, a long flow is as tall as its steps, a statement 236', () => {
    expect(provisionalHeight(cycle('c', 4))).toBe(330);
    expect(provisionalHeight(cycle('c', 6))).toBe(309);
    expect(provisionalHeight(cycle('c', 8))).toBe(300);
    expect(provisionalHeight(flow('f', 2))).toBe(220);
    expect(provisionalHeight(flow('f', 3))).toBe(260);
    expect(provisionalHeight(flow('f', 9))).toBe(360);
  });

  it('is always a plate height: 220 to 360', () => {
    for (let n = 1; n < 12; n += 1) {
      const h = provisionalHeight(flow('f', n));
      expect(h).toBeGreaterThanOrEqual(220);
      expect(h).toBeLessThanOrEqual(360);
    }
  });
});
