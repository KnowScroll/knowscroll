import { at } from '../util';
import type { PictureOf } from './common';
import { cloudOf, cloudShape, coarse, fitPolynomial, timeSpots } from './plot';
import { curveShapePoints } from './curve';

type Group = PictureOf<'scatter'>['groups'][number];
type Item = PictureOf<'timeline'>['items'][number];

const group = (over: Partial<Group> = {}): Group => ({
  id: 'g1',
  at: { x: 5, y: 5 },
  extent: 'medium',
  form: 'band',
  count: 12,
  ...over,
});

describe('coarse steps', () => {
  it('turn a whole step 0 to 10 into a position 0 to 1', () => {
    expect([0, 1, 5, 10].map(coarse)).toEqual([0, 0.1, 0.5, 1]);
  });
});

describe('the words of a scatter group as a cloud', () => {
  it('gives a bigger extent a longer cloud, and a blob a rounder one than a band', () => {
    const half = (extent: Group['extent']) => cloudShape(group({ extent })).size[0];
    expect(half('small')).toBeLessThan(half('medium'));
    expect(half('medium')).toBeLessThan(half('large'));
    const [bandLength, bandWidth] = cloudShape(group({ form: 'band' })).size;
    const [blobLength, blobWidth] = cloudShape(group({ form: 'blob' })).size;
    expect(blobLength).toBe(bandLength);
    expect(blobWidth / blobLength).toBeGreaterThan(bandWidth / bandLength);
  });

  it('leans up, down or upright, and bends as a hill or a bowl', () => {
    expect(cloudShape(group()).tilt).toBe(0);
    expect(cloudShape(group({ lean: 'rising' })).tilt).toBeGreaterThan(0);
    expect(cloudShape(group({ lean: 'falling' })).tilt).toBeLessThan(0);
    expect(cloudShape(group({ lean: 'upright' })).tilt).toBe(90);
    expect(cloudShape(group()).bend).toBe(0);
    expect(cloudShape(group({ bend: 'hill' })).bend).toBeGreaterThan(0);
    expect(cloudShape(group({ bend: 'bowl' })).bend).toBeLessThan(0);
  });
});

describe('the points of a cloud', () => {
  it('are the same on every draw and as many as the group says', () => {
    const a = cloudOf('p1', group({ count: 17 }));
    const b = cloudOf('p1', group({ count: 17 }));
    expect(a).toEqual(b);
    expect(a.points).toHaveLength(17);
    expect(a.ring).toHaveLength(24);
  });

  it('are seeded by the picture and by the group', () => {
    const base = cloudOf('p1', group());
    expect(cloudOf('p2', group())).not.toEqual(base);
    expect(cloudOf('p1', group({ id: 'g2' }))).not.toEqual(base);
  });

  it('stay inside the plot, even for a cloud that reaches past its edge', () => {
    for (const lean of ['flat', 'rising', 'falling', 'upright'] as const)
      for (const extent of ['small', 'medium', 'large'] as const)
        for (const form of ['band', 'blob'] as const)
          for (const at2 of [0, 5, 10]) {
            const { points } = cloudOf('p1', group({ lean, extent, form, bend: 'hill', at: { x: at2, y: at2 } }));
            for (const [x, y] of points) {
              expect(x).toBeGreaterThanOrEqual(0.03 - 1e-9);
              expect(x).toBeLessThanOrEqual(0.97 + 1e-9);
              expect(y).toBeGreaterThanOrEqual(0.03 - 1e-9);
              expect(y).toBeLessThanOrEqual(0.97 + 1e-9);
            }
          }
  });

  it('centre on the group, and a band lies along its lean', () => {
    const { points } = cloudOf('p1', group({ lean: 'rising', extent: 'large', count: 30 }));
    const meanX = points.reduce((s, [x]) => s + x, 0) / points.length;
    const meanY = points.reduce((s, [, y]) => s + y, 0) / points.length;
    expect(meanX).toBeCloseTo(0.5, 1);
    expect(meanY).toBeCloseTo(0.5, 1);
    const first = at(points, 0);
    const last = at(points, points.length - 1);
    // the band runs left to right as it rises
    expect(last[0]).toBeGreaterThan(first[0]);
    expect(last[1]).toBeGreaterThan(first[1]);
  });
});

describe('the fit of a line to points', () => {
  it('recovers a straight line and a parabola', () => {
    const line = fitPolynomial(
      [0, 0.25, 0.5, 0.75, 1].map((x): [number, number] => [x, 0.2 + 0.6 * x]),
      1,
    );
    expect(line[0]).toBeCloseTo(0.2);
    expect(line[1]).toBeCloseTo(0.6);
    const parabola = fitPolynomial(
      [0, 0.2, 0.4, 0.6, 0.8, 1].map((x): [number, number] => [x, 0.1 + 0.3 * x + 0.5 * x * x]),
      2,
    );
    expect(parabola[0]).toBeCloseTo(0.1);
    expect(parabola[1]).toBeCloseTo(0.3);
    expect(parabola[2]).toBeCloseTo(0.5);
  });
});

describe('the shapes of a curve', () => {
  it('stay inside 0 to 1 and run from the left edge to the right', () => {
    for (const shape of ['line', 'flat', 'rise', 'log', 's-curve', 'hill', 'bowl', 'fall', 'spike'] as const) {
      const pts = curveShapePoints(shape);
      expect(at(pts, 0)[0]).toBe(0);
      expect(at(pts, pts.length - 1)[0]).toBe(1);
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
      // a function of x: x never goes back
      pts.slice(1).forEach(([x], i) => expect(x).toBeGreaterThanOrEqual(at(pts, i)[0]));
    }
  });

  it('has the shape its name says', () => {
    const peak = (shape: Parameters<typeof curveShapePoints>[0]) =>
      curveShapePoints(shape).reduce((best, q) => (q[1] > best[1] ? q : best));
    expect(peak('hill')[0]).toBeCloseTo(0.5, 1);
    expect(peak('spike')[0]).toBeGreaterThan(0.3);
    expect(peak('spike')[0]).toBeLessThan(0.5);
    expect(peak('fall')[0]).toBe(0);
    expect(peak('rise')[0]).toBe(1);
    const bowl = curveShapePoints('bowl');
    expect(at(bowl, 40)[1]).toBeLessThan(at(bowl, 0)[1]);
    expect(at(bowl, 40)[1]).toBeLessThan(at(bowl, 80)[1]);
  });
});

const item = (id: string, over: Partial<Item> = {}): Item => ({ id, label: id, ...over });

describe('the places of a timeline', () => {
  it('puts a dated item at its date on the axis, and a stretch from its date to `until`', () => {
    const spots = timeSpots(
      [item('a', { at: '1400', until: '1600' }), item('b', { at: '1700' }), item('c', { at: '1800', until: '1900' })],
      { from: '1400', to: '1900' },
    );
    expect(spots[0]).toEqual({ kind: 'span', from: 0, to: 0.4 });
    expect(spots[1]).toEqual({ kind: 'at', from: 0.6, to: 0.6 });
    expect(spots[2]).toEqual({ kind: 'span', from: 0.8, to: 1 });
  });

  it('reads dates written with thousands commas', () => {
    const spots = timeSpots([item('a', { at: '1,000' }), item('b', { at: '2,000' })], { from: '1,000', to: '2,000' });
    expect(spots.map((s) => s.from)).toEqual([0, 1]);
  });

  it('spaces undated items evenly in order when none gives a length', () => {
    const spots = timeSpots([item('a'), item('b'), item('c'), item('d'), item('e')], undefined);
    expect(spots.map((s) => s.from)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(spots.every((s) => s.kind === 'at')).toBe(true);
  });

  it('gives an undated item its length as a share of the line: the longest is plainly the longest', () => {
    const spots = timeSpots(
      [
        item('a', { length: 'short' }),
        item('b', { length: 'long' }),
        item('c', { length: 'medium' }),
        item('d', { length: 'moment' }),
      ],
      {},
    );
    const width = (i: number) => at(spots, i).to - at(spots, i).from;
    expect(width(1)).toBeGreaterThan(width(2));
    expect(width(2)).toBeGreaterThan(width(0));
    expect(at(spots, 3).kind).toBe('at');
    // in order, never overlapping, inside the line
    spots.slice(1).forEach((s, i) => expect(s.from).toBeGreaterThan(at(spots, i).to));
    expect(at(spots, 0).from).toBe(0);
    expect(at(spots, 3).to).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('squeezes a crowd of long stretches so every item still fits in order', () => {
    const spots = timeSpots(
      Array.from({ length: 7 }, (_, i) => item(`i${i}`, { length: 'long' })),
      undefined,
    );
    spots.slice(1).forEach((s, i) => expect(s.from).toBeGreaterThan(at(spots, i).to));
    expect(at(spots, 6).to).toBeCloseTo(1, 6);
  });
});
