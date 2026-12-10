import { at, clamp, rng } from '../util';
import type { Point } from '../types';
import { figureValue } from '../../../model';
import type { PictureOf } from './common';

/**
 * The pure maths of the plotted kinds (`curve`, `scatter`, `timeline`): what the contract's coarse steps and closed words
 * mean on a plate. The product has no coordinates (D-432): a place is a whole step from 0 to 10, a cloud has an `extent`, a
 * `form`, a `lean` and a `bend`, a timeline without dates a `length`. The drawers turn those into the 0 to 1 positions the
 * round 6 prototype worked in, here, where a test can pin them.
 */

/** Whole steps of the contract, 0 to 10 (`CoarseStep`), as the 0 to 1 positions the plotted drawers work in. */
export const coarse = (step: number): number => step / 10;

// ------------------------------------------------------------------------------------------------------------- scatter

type ScatterGroup = PictureOf<'scatter'>['groups'][number];

/** Half the length of a cloud along its axis, in the 0 to 1 of the plot, by `extent`. */
const EXTENT_HALF = { small: 0.11, medium: 0.34, large: 0.55 } as const;
/** The lean of a cloud's axis, in degrees (up is positive, as on the plot). */
const LEAN_DEGREES = { flat: 0, rising: 40, falling: -40, upright: 90 } as const;
/** How strongly a cloud bows: a hill up, a bowl down. */
const BEND_AMOUNT = { none: 0, hill: 0.9, bowl: -0.9 } as const;

export interface CloudShape {
  /** Half-length along its axis and half-width across it, 0 to 1. */
  readonly size: readonly [number, number];
  /** Degrees of the axis. */
  readonly tilt: number;
  readonly bend: number;
}

/** What a group's words mean as a cloud: a band is long and thin along its axis, a blob a round cluster. */
export function cloudShape(group: ScatterGroup): CloudShape {
  const half = EXTENT_HALF[group.extent];
  const across = group.form === 'blob' ? half * 0.7 : 0.05 + 0.1 * half;
  return {
    size: [half, across],
    tilt: LEAN_DEGREES[group.lean ?? 'flat'],
    bend: BEND_AMOUNT[group.bend ?? 'none'],
  };
}

export interface Cloud {
  /** The points, 0 to 1 on each axis (y up), all inside the plot with its margin. */
  readonly points: readonly Point[];
  /** A ring around the cloud, for the dashed outline of a cloud that is picked out. */
  readonly ring: readonly Point[];
}

const gauss = (r: () => number): number => (r() + r() + r() - 1.5) / 1.5;

/** The margin of the plot a cloud keeps inside, 0 to 1. */
const MARGIN = 0.03;

/**
 * Where a group's points sit. Seeded by the picture's and the group's ids, so the same group is the same cloud on every
 * draw, in every style and every state. A cloud that would reach past the plot's edge is shrunk about its centre (by up to
 * half) rather than piled up against the edge.
 */
export function cloudOf(pictureId: string, group: ScatterGroup): Cloud {
  const r = rng(`${pictureId}:g:${group.id}`);
  const { size, tilt, bend } = cloudShape(group);
  const [a, b] = size;
  const cx = clamp(coarse(group.at.x), MARGIN, 1 - MARGIN);
  const cy = clamp(coarse(group.at.y), MARGIN, 1 - MARGIN);
  const th = (tilt * Math.PI) / 180;
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  const n = group.count;
  const local: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    let t: number;
    let u: number;
    if (group.form === 'blob') {
      t = gauss(r) * 1.05;
      u = gauss(r) * 1.05;
    } else {
      t = -1 + 2 * ((i + 0.15 + r() * 0.7) / n);
      u = gauss(r);
    }
    local.push([t * a, u * b + bend * 0.8 * (0.33 - t * t)]);
  }
  const xs = local.map(([x]) => x);
  const ys = local.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const ccx = (x0 + x1) / 2;
  const ccy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2 + 0.05;
  const ry = (y1 - y0) / 2 + 0.05;
  const ring: Point[] = Array.from({ length: 24 }, (_, i): Point => {
    const an = (i / 24) * Math.PI * 2;
    return [ccx + Math.cos(an) * rx * 1.12, ccy + Math.sin(an) * ry * 1.25];
  });
  const place = ([lx, ly]: Point): Point => [cx + lx * cos - ly * sin, cy + lx * sin + ly * cos];
  const raw = local.map(place);
  // shrink about the centre (by up to half) so the points are inside the plot; what still reaches past rests on its edge
  const room = (centre: number, values: readonly number[]): number => {
    const low = centre - Math.min(...values);
    const high = Math.max(...values) - centre;
    return Math.min(low > 0 ? (centre - MARGIN) / low : 1, high > 0 ? (1 - MARGIN - centre) / high : 1);
  };
  const s = clamp(
    Math.min(
      room(
        cx,
        raw.map(([x]) => x),
      ),
      room(
        cy,
        raw.map(([, y]) => y),
      ),
    ),
    0.5,
    1,
  );
  const shrink = ([x, y]: Point): Point => [
    clamp(cx + (x - cx) * s, MARGIN, 1 - MARGIN),
    clamp(cy + (y - cy) * s, MARGIN, 1 - MARGIN),
  ];
  return { points: raw.map(shrink), ring: ring.map((q) => shrink(place(q))) };
}

/** Least-squares coefficients (lowest power first) of a polynomial of degree 1 or 2 through the points. */
export function fitPolynomial(points: readonly Point[], degree: 1 | 2): number[] {
  const m = degree + 1;
  const A = Array.from({ length: m }, () => new Array<number>(m + 1).fill(0));
  for (const [x, y] of points)
    for (let i = 0; i < m; i += 1) {
      const row = at(A, i);
      for (let j = 0; j < m; j += 1) row[j] = at(row, j) + x ** (i + j);
      row[m] = at(row, m) + y * x ** i;
    }
  for (let c = 0; c < m; c += 1) {
    let pivot = c;
    for (let r2 = c + 1; r2 < m; r2 += 1) if (Math.abs(at(at(A, r2), c)) > Math.abs(at(at(A, pivot), c))) pivot = r2;
    [A[c], A[pivot]] = [at(A, pivot), at(A, c)];
    const pr = at(A, c);
    for (let r2 = 0; r2 < m; r2 += 1) {
      if (r2 === c) continue;
      const row = at(A, r2);
      const f = at(row, c) / (at(pr, c) || 1e-9);
      for (let c2 = c; c2 <= m; c2 += 1) row[c2] = at(row, c2) - f * at(pr, c2);
    }
  }
  return A.map((row, i) => at(row, m) / (at(row, i) || 1e-9));
}

// ----------------------------------------------------------------------------------------------------------- timeline

type TimelineItem = PictureOf<'timeline'>['items'][number];

/** Where an item sits along the time axis, 0 (start) to 1 (end): a moment (`from` equals `to`) or a stretch. */
export interface TimeSpot {
  readonly kind: 'at' | 'span';
  readonly from: number;
  readonly to: number;
}

/** How much of the line an undated stretch takes next to the others, as a share of the whole line. */
const LENGTH_SHARE = { moment: 0.02, short: 0.07, medium: 0.2, long: 0.45 } as const;
/** The least gap between two undated items, as a share of the line. */
const LEAST_GAP = 0.06;

/**
 * Where each item of a timeline sits along its axis. A dated axis (`from` and `to` both given) puts an item at its date and
 * stretches it to `until` when it has one; every date is read from the figure the text gives, and the rules of scroll-model
 * keep the dates in order and inside the axis. An undated one spaces its items evenly in order, and gives an item with a
 * `length` its share of the line (a `moment` is a dot), so the longest stretch is plainly the longest while nothing says how
 * long it is.
 */
export function timeSpots(items: readonly TimelineItem[], axis: PictureOf<'timeline'>['axis']): TimeSpot[] {
  if (axis?.from !== undefined && axis.to !== undefined) {
    const lo = figureValue(axis.from);
    const hi = figureValue(axis.to);
    const place = (v: string): number => clamp((figureValue(v) - lo) / (hi - lo || 1));
    return items.map((it): TimeSpot => {
      const from = it.at === undefined ? 0 : place(it.at);
      return it.until === undefined
        ? { kind: 'at', from, to: from }
        : { kind: 'span', from, to: Math.max(from, place(it.until)) };
    });
  }
  const share = items.map((it): number => (it.length === undefined ? 0 : LENGTH_SHARE[it.length]));
  const total = share.reduce((sum, v) => sum + v, 0);
  const gaps = Math.max(1, items.length - 1);
  const squeeze = total + LEAST_GAP * gaps > 1 ? (1 - LEAST_GAP * gaps) / total : 1;
  const gap = (1 - total * squeeze) / gaps;
  let cursor = 0;
  return items.map((it, i): TimeSpot => {
    const width = at(share, i) * squeeze;
    const from = cursor;
    cursor += width + gap;
    const to = from + width;
    return it.length === undefined || it.length === 'moment'
      ? { kind: 'at', from: (from + to) / 2, to: (from + to) / 2 }
      : { kind: 'span', from, to };
  });
}
