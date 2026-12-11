import type { Box, Label, Pen } from '../types';
import { makePlacer, overlapArea } from './placer';

/** A label of a given size that sits where it is moved to, as far as the placer reads one. */
function fakeLabel(width: number, height: number, text = 'label'): Label & { at: [number, number, string] } {
  const label = {
    at: [0, 0, 'middle'] as [number, number, string],
    el: { textContent: text } as unknown as SVGTextElement,
    height,
    ascent: height * 0.8,
    move(x: number, y: number, anchor = 'middle') {
      this.at = [x, y, anchor];
      return label;
    },
    box(): Box {
      const [x, y, anchor] = this.at;
      const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
      return { x: left, y: y - height * 0.8, width, height };
    },
  };
  return label as unknown as Label & { at: [number, number, string] };
}

const pen = {} as unknown as Pen;

describe('the label placer of the plotted kinds', () => {
  it('measures overlap of two boxes', () => {
    expect(overlapArea({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBe(25);
    expect(overlapArea({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 0, width: 5, height: 5 })).toBe(0);
  });

  it('blocks a polyline with small boxes along it', () => {
    const pl = makePlacer(pen, 344, 3);
    pl.blockPoly(
      [
        [0, 0],
        [20, 0],
      ],
      3,
      5,
    );
    expect(pl.obs).toHaveLength(5);
    expect(pl.obs[0]).toEqual({ x: -3, y: -3, width: 6, height: 6 });
  });

  it('scores a spot outside the plate worst, a free one by the cost of its distance only, and one on an obstacle by its overlap', () => {
    const pl = makePlacer(pen, 344, 3);
    const lab = fakeLabel(40, 16);
    expect(pl.scoreAt(lab, null, 5, 100, 'middle').score).toBeGreaterThanOrEqual(1e5);
    expect(pl.scoreAt(lab, null, 180, 100, 'middle', 2).score).toBe(2);
    pl.push({ x: 160, y: 80, width: 40, height: 30 });
    expect(pl.scoreAt(lab, null, 180, 100, 'middle').score).toBeGreaterThan(1000);
  });

  it('charges a label whose text was cut, so a whole wording wins', () => {
    const pl = makePlacer(pen, 344, 3);
    expect(pl.scoreAt(fakeLabel(40, 16, 'a cut…'), null, 180, 100, 'middle').score).toBeGreaterThanOrEqual(1e4);
  });

  it('puts a label beside its anchor where nothing is, and keeps off an obstacle on the way', () => {
    const pl = makePlacer(pen, 344, 3);
    const lab = fakeLabel(60, 16);
    const free = pl.putLabel(lab, [{ x: 150, y: 150, pad: 8 }]);
    expect(free.score).toBeLessThan(40);
    // a wall of obstacles on every side of the anchor within reach: the best spot is then in the free air farther off
    pl.push({ x: 60, y: 60, width: 200, height: 180 });
    const crowded = pl.putLabel(fakeLabel(60, 16), [{ x: 150, y: 150, pad: 8 }]);
    expect(crowded.score).toBeLessThan(1000);
    expect(crowded.a).not.toBeNull();
  });

  it('draws no leader for a label next to what it names, and one for a label far from it', () => {
    const k = {
      el: (_tag: string, attrs: Record<string, unknown>) => ({ attrs }) as unknown as SVGPathElement,
      penFor: () => ({ line: () => 'M0 0L1 1' }),
      layer: () => ({}),
      pal: { ink2: '#000' },
    } as unknown as Pen;
    const pl = makePlacer(k, 344, 3);
    const lab = fakeLabel(60, 16);
    lab.move(100, 100, 'middle');
    const near = { score: 0, x: 100, y: 100, an: 'middle' as const, r: lab.box(), a: { x: 100, y: 120, pad: 8 } };
    expect(pl.leader('a', near, lab)).toBeNull();
    const far = { ...near, a: { x: 100, y: 200, pad: 8 } };
    expect(pl.leader('b', far, lab)).not.toBeNull();
  });
});
