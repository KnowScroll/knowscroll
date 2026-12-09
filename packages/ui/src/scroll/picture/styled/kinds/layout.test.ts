import type { Box, Label, Pen } from '../types';
import { boxHit, sketchNote, stopShort } from './layout';

/** A label that sits where it is moved and is as wide and tall as it is told, with no browser to measure it. */
function fakeLabel(width: number, height: number, ascent = 11): Label & { at: Box; removed: jest.Mock } {
  const removed = jest.fn();
  const label = {
    at: { x: 0, y: 0, width, height },
    removed,
    el: { remove: removed } as unknown as SVGTextElement,
    rows: 1,
    size: 14,
    lh: 1.12,
    height,
    ascent,
    tone: () => label,
    move(x: number, y: number) {
      label.at = { x, y: y - ascent, width, height };
      return label;
    },
    box: () => label.at,
  };
  return label;
}

/** A pen whose `text` puts the label where it is asked, as the real one does. */
const penWith = (label: Label): Pen =>
  ({
    text: (_where: unknown, _text: string, o: { x?: number; y?: number }) => label.move(o.x ?? 0, o.y ?? 0),
  }) as unknown as Pen;

describe('whether two boxes touch', () => {
  const box: Box = { x: 10, y: 10, width: 20, height: 10 };

  it('counts overlap, and air under the pad, as touching', () => {
    expect(boxHit(box, { x: 25, y: 12, width: 20, height: 10 })).toBe(true);
    expect(boxHit(box, { x: 30.5, y: 10, width: 5, height: 10 })).toBe(true);
    expect(boxHit(box, { x: 31, y: 10, width: 5, height: 10 })).toBe(false);
    expect(boxHit(box, { x: 10, y: 40, width: 20, height: 10 })).toBe(false);
    expect(boxHit(box, { x: 32, y: 10, width: 5, height: 10 }, 3)).toBe(true);
  });
});

describe('the "sketch, not to scale" note under a plot', () => {
  const H = 300;

  it('stays bottom left when nothing is there', () => {
    const label = fakeLabel(100, 14);
    const placed = sketchNote(penWith(label), [], H, { caption: 'A plot.' });
    expect(placed).toEqual({ lab: label, caption: null });
    expect(label.at).toEqual({ x: 10, y: H - 9 - 11, width: 100, height: 14 });
  });

  it('drops one line when something is in its place, if the plate has room below', () => {
    const label = fakeLabel(100, 14);
    const axisLabel: Box = { x: 0, y: H - 30, width: 200, height: 20 };
    const placed = sketchNote(penWith(label), [axisLabel], H - 3 + 40, { caption: 'A plot.' }, { y: H - 9 });
    expect(placed.lab).toBe(label);
    expect(label.at.y).toBeGreaterThanOrEqual(axisLabel.y + axisLabel.height);
  });

  it('moves its words to the caption when neither place is clear', () => {
    const label = fakeLabel(100, 14);
    const blocker: Box = { x: 0, y: H - 40, width: 360, height: 40 };
    const placed = sketchNote(penWith(label), [blocker], H, { caption: 'Schematic, after Snow. ' });
    expect(placed.lab).toBeNull();
    expect(placed.caption).toBe('Schematic, after Snow. Sketch, not to scale.');
    expect(label.removed).toHaveBeenCalled();
  });

  it('writes the caption alone when the picture has none', () => {
    const label = fakeLabel(100, 14);
    const placed = sketchNote(penWith(label), [{ x: 0, y: H - 40, width: 360, height: 40 }], H, {});
    expect(placed.caption).toBe('Sketch, not to scale.');
  });
});

describe('where an arrow ends', () => {
  const number: Box = { x: 190, y: 100, width: 36, height: 18 };

  it('is where it was asked to end when nothing stands in its way', () => {
    expect(stopShort([208, 40], [208, 90], [number])).toEqual([208, 90]);
    expect(stopShort([208, 40], [260, 160], [number])).toEqual([260, 160]);
    expect(stopShort([208, 40], [208, 90], [])).toEqual([208, 90]);
  });

  it('stops short of a number it would run through, on the arrow, in front of the number', () => {
    const [x, y] = stopShort([208, 40], [208, 150], [number]);
    expect(x).toBe(208);
    // walked in steps of 2, the arrow is first inside the box's 1-unit pad at y = 100, and stops 3 short of that
    expect(y).toBe(97);
    expect(y).toBeLessThan(number.y - 1);
    expect(y).toBeGreaterThan(40);
  });

  it('stops at the first of several, and keeps its direction when it is slanted', () => {
    const second: Box = { x: 190, y: 130, width: 36, height: 18 };
    const [, y] = stopShort([208, 40], [208, 150], [second, number]);
    expect(y).toBeLessThan(number.y);
    const [sx, sy] = stopShort([100, 40], [240, 160], [{ x: 150, y: 70, width: 40, height: 30 }]);
    expect(sx).toBeGreaterThan(100);
    expect((sy - 40) / (sx - 100)).toBeCloseTo(120 / 140, 5);
  });

  it('has nowhere to go when it starts inside a box', () => {
    expect(stopShort([200, 105], [208, 150], [number])).toEqual([200, 105]);
    expect(stopShort([5, 5], [5, 5], [number])).toEqual([5, 5]);
  });
});
