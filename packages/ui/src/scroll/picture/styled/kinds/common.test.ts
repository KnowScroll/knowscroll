import type { Box, Label } from '../types';
import { clearBelow } from './common';

/** A label at a place with a box of its own (what a browser would measure), as far as `clearBelow` reads one. */
function labelAt(x: number, y: number, box: Box): Label & { box: () => Box } {
  const attrs = new Map<string, string>([
    ['x', String(x)],
    ['y', String(y)],
  ]);
  const label = {
    el: { getAttribute: (name: string) => attrs.get(name) ?? null } as unknown as SVGTextElement,
    moved: [] as [number, number][],
    move(nx: number, ny: number) {
      attrs.set('x', String(nx));
      attrs.set('y', String(ny));
      this.moved.push([nx, ny]);
      return label as unknown as Label;
    },
    box: () => box,
  };
  return label as unknown as Label & { box: () => Box };
}

describe('setting one label under another by their real boxes', () => {
  it('leaves a label alone that already clears the one above by the air asked for', () => {
    const upper = labelAt(10, 100, { x: 10, y: 82, width: 140, height: 25 });
    const lower = labelAt(10, 125, { x: 10, y: 110, width: 200, height: 21 });
    clearBelow(upper, lower, 2);
    expect((lower as unknown as { moved: unknown[] }).moved).toEqual([]);
  });

  it('moves a label down by exactly what is missing when the boxes touch or overlap', () => {
    // upper's box ends at 107; lower's box starts at 105: with 2 of air it must start at 109
    const upper = labelAt(10, 100, { x: 10, y: 82, width: 140, height: 25 });
    const lower = labelAt(10, 120, { x: 10, y: 105, width: 200, height: 21 });
    clearBelow(upper, lower, 2);
    expect((lower as unknown as { moved: [number, number][] }).moved).toEqual([[10, 124]]);
  });

  it('keeps the x of the label it moves, and takes 2 units of air by default', () => {
    const upper = labelAt(30, 100, { x: 30, y: 80, width: 100, height: 30 });
    const lower = labelAt(37, 118, { x: 37, y: 110, width: 100, height: 20 });
    clearBelow(upper, lower);
    expect((lower as unknown as { moved: [number, number][] }).moved).toEqual([[37, 120]]);
  });
});
