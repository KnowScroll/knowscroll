import { at, clamp, lerp } from '../util';
import type { Box, Label, Pen } from '../types';

/**
 * The label placer the plotted kinds share (`curve` and `scatter`; round 5's prototype had a copy in each). A plot's labels
 * are not set beside a fixed slot: each is tried around the anchors of the piece it names (a point, a stretch, a ring of a
 * cloud) at several distances and offsets, and the spot that overlaps the fewest obstacles wins, with a pencil leader from
 * the label to the piece when it lands far from it. Obstacles are the axes, the curves and clouds (`blockPoly`,
 * `blockPt`), the axis words and every label already placed.
 */

export type Dir = 'above' | 'below' | 'right' | 'left';
export type Anchor = {
  readonly x: number;
  readonly y: number;
  /** How far the piece reaches around its anchor: a label starts this far away. */
  readonly pad?: number;
  /** The sides to try, instead of all four. */
  readonly d?: readonly Dir[];
};

/** An explicit place to try: `y` is given the label's height and ascent, so a spot can be "above the line". */
export interface Spot {
  readonly x: number;
  readonly y: (height: number, ascent: number) => number;
  readonly an: 'start' | 'middle' | 'end';
}

/** A spot that was scored: where to put the label, the box it would take (with air), and the anchor it is for. */
export interface Best {
  score: number;
  readonly x: number;
  readonly y: number;
  readonly an: 'start' | 'middle' | 'end';
  readonly r: Box;
  readonly a: Anchor | null;
}

/** A label placed by `place1`: its best spot and the penalty for a narrow or tall wrap. */
export interface Pick extends Best {
  readonly lab: Label;
  readonly vp: number;
}

export const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** A best spot scoring this much or more overlaps something (or is cut): the plate's free air is searched too. */
const FREE_AIR_BELOW = 500;
const DIRS: readonly Dir[] = ['above', 'below', 'right', 'left'];
const OFFSETS = [0, -12, 12, -26, 26, -42, 42, -62, 62] as const;
/** The wraps tried for a label, widest first: the width and the most lines. */
const VARIANTS = [
  [150, 2],
  [120, 2],
  [98, 3],
  [80, 3],
  // wider or taller wraps, tried only when the usual ones leave the label cut or on something
  [190, 2],
  [230, 1],
  [92, 4],
] as const;

export interface Placer {
  /** The obstacles, as boxes in plate units. */
  readonly obs: Box[];
  blockPt(x: number, y: number, pad: number): void;
  blockPoly(pts: readonly (readonly [number, number])[], pad: number, step?: number): void;
  /** Adds a box the labels must keep out of. */
  push(box: Box): void;
  scoreAt(
    lab: Label,
    a: Anchor | null,
    x: number,
    y: number,
    an: 'start' | 'middle' | 'end',
    extra?: number,
  ): { score: number; r: Box };
  /** The best spot around the anchors (or, with `spots`, among those given) for a label; nothing is committed. */
  putLabel(lab: Label, anchors: readonly Anchor[], dirs?: readonly Dir[], spots?: readonly Spot[] | null): Best;
  /** Puts the label at the spot and makes it an obstacle. */
  commit(lab: Label, best: Best): void;
  /** The best wrap and spot for a text around its anchors; the other tries are removed. */
  place1(text: string, anchors: readonly Anchor[], own: string, size: number): Pick;
  /** Each label looks again with the others in place (two rounds): returns the picks, replaced where a better spot was found. */
  refine(picks: Pick[], again: (i: number) => Pick): void;
  /** A short dotted pencil line from a label to what it names, when the label is far from it; null otherwise. */
  leader(key: string, pick: Best, lab: Label): SVGPathElement | null;
}

/**
 * `anchorWeight` is how much a later anchor of a piece costs (3 for a curve, whose first anchor is the best, 1.2 for a
 * cloud, whose ring is all about as good). `H` is the plate's height.
 */
export function makePlacer(k: Pen, H: number, anchorWeight: number): Placer {
  const obs: Box[] = [];
  const blockPt = (x: number, y: number, pad: number): void => {
    obs.push({ x: x - pad, y: y - pad, width: pad * 2, height: pad * 2 });
  };
  const blockPoly = (pts: readonly (readonly [number, number])[], pad: number, step = 5): void => {
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = at(pts, i);
      const b = at(pts, i + 1);
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let s = 0; s <= n; s += 1) blockPt(lerp(a[0], b[0], s / n), lerp(a[1], b[1], s / n), pad);
    }
  };
  // a label far from its piece needs a pencil leader, which must not cross anything
  const leaderPenalty = (a: Anchor, pad: number, b: Box): number => {
    const bx = clamp(a.x, b.x, b.x + b.width);
    const by = clamp(a.y, b.y, b.y + b.height);
    const dd = Math.hypot(a.x - bx, a.y - by);
    if (dd <= pad + 16) return 0;
    let sc = 6;
    for (const t of [0.35, 0.5, 0.65, 0.8, 0.92]) {
      const qx = lerp(a.x, bx, t);
      const qy = lerp(a.y, by, t);
      if (Math.hypot(qx - a.x, qy - a.y) < pad + 8) continue;
      if (obs.some((o) => qx > o.x && qx < o.x + o.width && qy > o.y && qy < o.y + o.height)) sc += 30;
    }
    return sc;
  };
  // A label's box moves with it and does not change shape, so it is measured once, at the origin, and the box at any spot is
  // worked out from that: trying a spot costs no layout. (The label is put where it goes by `commit`, which a drawer then reads.)
  const shapes = new WeakMap<Label, { readonly width: number; readonly height: number; readonly top: number }>();
  const boxAt = (lab: Label, x: number, y: number, an: 'start' | 'middle' | 'end'): Box => {
    let shape = shapes.get(lab);
    if (!shape) {
      lab.move(0, 0, 'start');
      const b = lab.box();
      shape = { width: b.width, height: b.height, top: -b.y };
      shapes.set(lab, shape);
    }
    const x0 = an === 'start' ? x : an === 'end' ? x - shape.width : x - shape.width / 2;
    return { x: x0, y: y - shape.top, width: shape.width, height: shape.height };
  };
  const scoreAt: Placer['scoreAt'] = (lab, a, x, y, an, extra = 0) => {
    const b = boxAt(lab, x, y, an);
    const r = { x: b.x - 3, y: b.y - 2, width: b.width + 6, height: b.height + 4 };
    let score = r.x < 3 || r.y < 3 || r.x + r.width > 357 || r.y + r.height > H - 3 ? 1e5 : 0;
    for (const o of obs) score += overlapArea(r, o) * 40;
    if (a) score += leaderPenalty(a, a.pad ?? 6, b);
    if ((lab.el.textContent ?? '').includes('…')) score += 1e4;
    return { score: score + extra, r };
  };
  const putLabel: Placer['putLabel'] = (lab, anchors, dirs = DIRS, spots = null) => {
    const h = lab.height;
    const asc = lab.ascent;
    let best: Best | null = null;
    if (spots) {
      for (const [ci, c] of spots.entries()) {
        const y = c.y(h, asc);
        const q = scoreAt(lab, null, c.x, y, c.an, ci * 0.5);
        if (!best || q.score < best.score) best = { score: q.score, x: c.x, y, an: c.an, r: q.r, a: null };
      }
    } else {
      for (const [ai, a] of anchors.entries()) {
        const pad = a.pad ?? 6;
        for (const [di, dir] of (a.d ?? dirs).entries())
          for (const g of [pad + 5, pad + 12, pad + 22, pad + 38, pad + 58])
            for (const s of OFFSETS) {
              let x: number;
              let y: number;
              let an: 'start' | 'middle' | 'end';
              if (dir === 'right') {
                x = a.x + g;
                y = a.y - h / 2 + asc + s;
                an = 'start';
              } else if (dir === 'left') {
                x = a.x - g;
                y = a.y - h / 2 + asc + s;
                an = 'end';
              } else if (dir === 'above') {
                x = a.x + s * 1.6;
                y = a.y - g - h + asc;
                an = 'middle';
              } else {
                x = a.x + s * 1.6;
                y = a.y + g + asc;
                an = 'middle';
              }
              const q = scoreAt(lab, a, x, y, an, ai * anchorWeight + di * 1.5 + Math.abs(s) * 0.1 + g * 0.15);
              if (!best || q.score < best.score) best = { score: q.score, x, y, an, r: q.r, a };
            }
      }
    }
    // Crowded around the piece: try the free air of the whole plate, with a leader from the nearest anchor.
    if (!spots && anchors.length > 0 && (!best || best.score >= FREE_AIR_BELOW)) {
      for (let gy = 20 + asc; gy <= H - 24; gy += 16)
        for (let gx = 24; gx <= 336; gx += 24) {
          let near = at(anchors, 0);
          let nd = Infinity;
          for (const a of anchors) {
            const dd = Math.hypot(a.x - gx, a.y - gy);
            if (dd < nd) {
              nd = dd;
              near = a;
            }
          }
          const q = scoreAt(lab, near, gx, gy, 'middle', 4 + nd * 0.2);
          if (!best || q.score < best.score) best = { score: q.score, x: gx, y: gy, an: 'middle', r: q.r, a: near };
        }
    }
    if (!best) throw new RangeError('no place to try for a label');
    return best;
  };
  const commit: Placer['commit'] = (lab, best) => {
    lab.move(best.x, best.y, best.an);
    obs.push(best.r);
  };
  const place1: Placer['place1'] = (text, anchors, own, size) => {
    let pick: Pick | null = null;
    for (const [mw, ln] of VARIANTS) {
      const lab = k.text('labels', text, { x: 0, y: 0, size, anchor: 'middle', maxW: mw, lines: ln, min: 14.5, own });
      const best = putLabel(lab, anchors);
      const vp = (ln > 2 ? 5 : 0) + (mw < 150 ? 2 : 0);
      best.score += vp;
      if (!pick || best.score < pick.score) {
        pick?.lab.el.remove();
        pick = { ...best, lab, vp };
      } else lab.el.remove();
      if (pick.score < 8) break;
    }
    if (!pick) throw new RangeError('no label was placed');
    return pick;
  };
  const refine: Placer['refine'] = (picks, again) => {
    for (let round = 0; round < 2; round += 1)
      picks.forEach((old, i) => {
        const index = obs.indexOf(old.r);
        if (index >= 0) obs.splice(index, 1);
        const cur = scoreAt(old.lab, old.a, old.x, old.y, old.an, 0).score + old.vp;
        const np = again(i);
        if (np.score < cur - 1) {
          old.lab.el.remove();
          commit(np.lab, np);
          picks[i] = np;
        } else {
          np.lab.el.remove();
          old.lab.move(old.x, old.y, old.an);
          const r = scoreAt(old.lab, old.a, old.x, old.y, old.an, 0).r;
          picks[i] = { ...old, r };
          obs.push(r);
        }
      });
  };
  const leader: Placer['leader'] = (key, pick, lab) => {
    const a = pick.a;
    if (!a) return null;
    const b = lab.box();
    const nx = clamp(a.x, b.x, b.x + b.width);
    const ny = clamp(a.y, b.y, b.y + b.height);
    const d = Math.hypot(a.x - nx, a.y - ny);
    const pad = a.pad ?? 6;
    if (d <= pad + 16) return null;
    const ux = (nx - a.x) / d;
    const uy = (ny - a.y) / d;
    return k.el(
      'path',
      {
        d: k.penFor(`ld${key}`).line(a.x + ux * (pad + 1), a.y + uy * (pad + 1), nx - ux * 3, ny - uy * 3, 1.4),
        fill: 'none',
        stroke: k.pal.ink2,
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
        'stroke-dasharray': '1 4.5',
      },
      k.layer('shapes'),
    );
  };
  return { obs, blockPt, blockPoly, push: (b) => void obs.push(b), scoreAt, putLabel, commit, place1, refine, leader };
}
