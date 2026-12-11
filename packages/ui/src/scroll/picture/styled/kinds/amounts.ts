import { figureValue, isSketch } from '../../../model';
import { at, clamp, ease, f1, lerp } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { Box, DrawEnv, Label, Part, Point, StateList, StyledDrawing, Swipe, TextOptions, Tween } from '../types';
import { fmt, focusFn, toneOf, type PictureOf } from './common';
import { sketchNote } from './layout';

type AmountsPicture = PictureOf<'amounts'>;
type PictureFlow = AmountsPicture['flows'][number];

/** The plate width. */
const W = 360;

/** A node of the layout: a real one of the picture, or the invisible end of a flow that enters or leaves it. */
interface ANode {
  readonly id: string;
  readonly ghost: boolean;
}

/** A flow with both ends: a flow that enters or leaves the picture has an invisible node at the open end. */
interface AFlow {
  readonly f: PictureFlow;
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly back: boolean;
}

interface Band {
  readonly fw: AFlow;
  readonly i: number;
  readonly w: number;
  readonly S: { x: number; y: number };
  readonly E: { x: number; y: number };
  readonly pts: readonly Point[];
  readonly down: boolean;
  poly: readonly Point[];
  dense: readonly Point[];
  bb: Box;
}

/** The size a flow's band takes in the layout: its figure when every flow has one, else its qualitative size. */
export function flowUnits(flows: readonly PictureFlow[]): readonly number[] {
  const numbers = flows.every((f) => f.value !== undefined && Number.isFinite(figureValue(f.value)));
  return flows.map((f) => (numbers && f.value !== undefined ? Math.max(0, figureValue(f.value)) : (f.size ?? 2)));
}

/**
 * The level of each node, top to bottom: one below the lowest node that feeds it, never more than four levels (a `back`
 * flow does not count: it returns an amount to a node higher up).
 */
export function amountLevels(
  nodes: readonly { readonly id: string }[],
  flows: readonly { readonly from: string; readonly to: string; readonly back: boolean }[],
): { readonly level: ReadonlyMap<string, number>; readonly count: number } {
  const lvl = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let round = 0; round < nodes.length + 1; round += 1)
    flows.forEach((f) => {
      if (!f.back && lvl.has(f.from) && lvl.has(f.to))
        lvl.set(f.to, Math.max(lvl.get(f.to) ?? 0, (lvl.get(f.from) ?? 0) + 1));
    });
  const count = Math.min(4, Math.max(0, ...lvl.values()) + 1);
  nodes.forEach((n) => lvl.set(n.id, Math.min(lvl.get(n.id) ?? 0, count - 1)));
  return { level: lvl, count };
}

const rgba = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

const insideBox = (px: number, py: number, r: Box): boolean =>
  px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height;

/** Whether the point is inside a closed polygon (even-odd). */
function inPoly(px: number, py: number, P: readonly Point[]): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i, i += 1) {
    const a = at(P, i);
    const b = at(P, j);
    if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

type Anchor = 'start' | 'middle' | 'end';
/** A place a label may go: x, the centre line, the anchor, a cost; then the point it names and the band to skip. */
type Cand = readonly [
  number,
  number,
  Anchor,
  number,
  (number | undefined)?,
  (number | undefined)?,
  (number | undefined)?,
];

interface Placed {
  readonly sc: number;
  readonly x: number;
  readonly yc: number;
  readonly anchor: Anchor;
  readonly r: Box;
}

interface Geo {
  readonly w: number;
  readonly h: number;
  readonly dx: number;
  readonly dy: number;
}

interface NodeLab {
  readonly n: PictureAmountNode;
  readonly np: { readonly n: PictureAmountNode; readonly part: Part; readonly x: number; readonly w: number };
  readonly lab: Label;
  readonly vars: readonly Label[];
}

type PictureAmountNode = AmountsPicture['nodes'][number];

interface FlowLab {
  readonly bd: Band;
  readonly lab: Label | null;
  readonly vars: readonly Label[];
  readonly vlab: Label | null;
  readonly comb: Label | null;
}

interface Built {
  readonly drawing: StyledDrawing;
  /** How many labels found no clear spot (the wrapper then asks for more height between the levels). */
  readonly hard: number;
}

/**
 * One drawing of an amounts picture. `extra` adds height between the levels (the wrapper asks for more when a label could
 * not find a clear spot).
 */
function build(svg: SVGSVGElement, pic: AmountsPicture, states: StateList, env: DrawEnv, extra: number): Built {
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const tl = makeTimeline(states);
  const REAL = pic.nodes;
  const N = pic.flows.length;
  // a flow with no `to` leaves the picture and one with no `from` enters it: each gets an invisible end node so the layout makes room
  const NODES: ANode[] = REAL.map((n) => ({ id: n.id, ghost: false }));
  const FLOWS: AFlow[] = pic.flows.map((f) => {
    let to = f.to;
    let from = f.from;
    if (to === undefined) {
      to = `__out:${f.id}`;
      NODES.push({ id: to, ghost: true });
    }
    if (from === undefined) {
      from = `__in:${f.id}`;
      NODES.push({ id: from, ghost: true });
    }
    return { f, id: f.id, from, to, back: f.back === true };
  });
  const hasNums =
    FLOWS.length > 0 && FLOWS.every(({ f }) => f.value !== undefined && Number.isFinite(figureValue(f.value)));
  const unitList = flowUnits(pic.flows);
  const unitsOf = (fw: AFlow): number => at(unitList, FLOWS.indexOf(fw));
  const ghostOf = new Map(NODES.map((n) => [n.id, n.ghost]));

  // ---------------------------------------------------------------- levels
  const { level: lvl, count: L } = amountLevels(NODES, FLOWS);
  const lv = (id: string): number => lvl.get(id) ?? 0;
  const dirDown = (fw: AFlow): boolean => !fw.back;
  // sums on each edge of a node (in units)
  const edgeU = new Map<string, { top: number; bottom: number }>(NODES.map((n) => [n.id, { top: 0, bottom: 0 }]));
  const edge = (id: string): { top: number; bottom: number } => {
    const e = edgeU.get(id);
    if (!e) throw new Error('a flow names no node');
    return e;
  };
  FLOWS.forEach((fw) => {
    const u = unitsOf(fw);
    if (dirDown(fw)) {
      edge(fw.from).bottom += u;
      edge(fw.to).top += u;
    } else {
      edge(fw.from).top += u;
      edge(fw.to).bottom += u;
    }
  });
  const nodeU = (id: string): number => Math.max(edge(id).top, edge(id).bottom, hasNums ? 0 : 1);
  // bands side by side on one edge keep a small gap, so their arrow heads do not overlap
  const SG = 7;
  const cnt = new Map<string, { top: number; bottom: number }>(NODES.map((n) => [n.id, { top: 0, bottom: 0 }]));
  const count = (id: string): { top: number; bottom: number } => {
    const e = cnt.get(id);
    if (!e) throw new Error('a flow names no node');
    return e;
  };
  FLOWS.forEach((fw) => {
    if (dirDown(fw)) {
      count(fw.from).bottom += 1;
      count(fw.to).top += 1;
    } else {
      count(fw.from).top += 1;
      count(fw.to).bottom += 1;
    }
  });
  const gapsOf = (id: string): number => Math.max(0, count(id).top - 1, count(id).bottom - 1) * SG;
  const maxU = Math.max(...FLOWS.map(unitsOf), 1);
  const rows: ANode[][] = [];
  for (let l = 0; l < L; l += 1) rows.push(NODES.filter((n) => lv(n.id) === l));
  const PAD = 6;
  const GAPMIN = 58;
  let scale = hasNums ? 28 / maxU : 5;
  rows.forEach((r) => {
    if (r.length === 0) return;
    const total = r.reduce((a, n) => a + nodeU(n.id), 0);
    const room = 336 - (r.length - 1) * GAPMIN - r.length * PAD * 2 - r.reduce((a, n) => a + gapsOf(n.id), 0);
    scale = Math.min(scale, room / Math.max(total, 1e-9));
  });
  const bw = (id: string): number => Math.max(26, nodeU(id) * scale + PAD * 2 + gapsOf(id));
  const wOf = (fw: AFlow): number => Math.max(hasNums ? 4 : 6, unitsOf(fw) * scale);

  // ---------------------------------------------------------------- positions
  const X = new Map<string, number>(); // centre x of each node
  const xOf = (id: string): number => X.get(id) ?? 0;
  rows.forEach((r) => {
    r.forEach((n, i) => X.set(n.id, (W * (i + 1)) / (r.length + 1)));
  });
  const neigh = (n: ANode, upper: boolean): string[] =>
    FLOWS.filter((fw) => fw.from === n.id || fw.to === n.id)
      .map((fw) => (fw.from === n.id ? fw.to : fw.from))
      .filter((id) => lvl.has(id) && lv(id) === lv(n.id) + (upper ? -1 : 1));
  const resolve = (r: ANode[]): void => {
    r.sort((a, b) => xOf(a.id) - xOf(b.id));
    for (let pass = 0; pass < 3; pass += 1) {
      for (let i = 1; i < r.length; i += 1) {
        const p = at(r, i - 1);
        const q = at(r, i);
        const need = bw(p.id) / 2 + bw(q.id) / 2 + GAPMIN;
        if (xOf(q.id) - xOf(p.id) < need) {
          const mid = (xOf(q.id) + xOf(p.id)) / 2;
          X.set(p.id, mid - need / 2);
          X.set(q.id, mid + need / 2);
        }
      }
      r.forEach((n) => X.set(n.id, clamp(xOf(n.id), 8 + bw(n.id) / 2, 352 - bw(n.id) / 2)));
    }
  };
  for (let sweep = 0; sweep < 4; sweep += 1) {
    for (let l = 1; l < L; l += 1) {
      const row = at(rows, l);
      row.forEach((n) => {
        const ps = neigh(n, true);
        if (ps.length === 0) return;
        let a = 0;
        let b = 0;
        FLOWS.forEach((fw) => {
          const o = fw.from === n.id ? fw.to : fw.to === n.id ? fw.from : null;
          if (o !== null && ps.includes(o)) {
            a += xOf(o) * unitsOf(fw);
            b += unitsOf(fw);
          }
        });
        const bx = a / Math.max(b, 1e-9);
        X.set(n.id, row.length > 1 ? 0.3 * bx + 0.7 * xOf(n.id) : bx);
      });
      resolve(row);
    }
    for (let l = L - 2; l >= 0; l -= 1) {
      const row = at(rows, l);
      row.forEach((n) => {
        const cs = neigh(n, false);
        if (cs.length > 0)
          X.set(
            n.id,
            (cs.reduce((a, id) => a + xOf(id), 0) / cs.length) * (row.length > 1 ? 0.3 : 0.7) +
              xOf(n.id) * (row.length > 1 ? 0.7 : 0.3),
          );
      });
      resolve(row);
    }
  }
  rows.forEach((r) => {
    if (r.length > 1) {
      r.forEach((n) => X.set(n.id, 180 + (xOf(n.id) - 180) * 1.55));
      resolve(r);
    }
  });
  const barH = 12;
  const top0 = 34;
  // the height is shared between the gaps in proportion to how many bands cross each (more bands, more room for their labels)
  const totalGap = L === 1 ? 0 : Math.min(264, (L === 2 ? 150 : 264) + extra);
  const wts: number[] = [];
  for (let l = 0; l < L - 1; l += 1)
    wts.push(
      1.2 + FLOWS.filter((fw) => Math.min(lv(fw.from), lv(fw.to)) <= l && Math.max(lv(fw.from), lv(fw.to)) > l).length,
    );
  const wsum = wts.reduce((a, b) => a + b, 0) || 1;
  const levelY: number[] = [top0];
  wts.forEach((w) => levelY.push(at(levelY, levelY.length - 1) + (totalGap * w) / wsum));
  const Y = new Map<string, number>(NODES.map((n) => [n.id, at(levelY, lv(n.id))]));
  const yOf = (id: string): number => Y.get(id) ?? 0;
  const Hneed = at(levelY, L - 1) + barH + 50;

  // ---------------------------------------------------------------- slots along node edges (no crossings: sorted by the other end)
  const slot = new Map<string, { sx?: number; ex?: number }>(); // flowId -> where it leaves and enters
  NODES.forEach((n) => {
    (['top', 'bottom'] as const).forEach((side) => {
      const here = FLOWS.map((fw, i) => ({ fw, i, ox: 0 })).filter(({ fw }) =>
        dirDown(fw)
          ? side === 'bottom'
            ? fw.from === n.id
            : fw.to === n.id
          : side === 'top'
            ? fw.from === n.id
            : fw.to === n.id,
      );
      here.forEach((h) => {
        const other = h.fw.from === n.id ? h.fw.to : h.fw.from;
        h.ox = lvl.has(other) ? xOf(other) : xOf(n.id);
      });
      here.sort((a, b) => a.ox - b.ox || a.i - b.i);
      const total = here.reduce((a, h) => a + wOf(h.fw), 0) + (here.length - 1) * SG;
      let x = xOf(n.id) - total / 2;
      here.forEach((h) => {
        const c = x + wOf(h.fw) / 2;
        x += wOf(h.fw) + SG;
        const s = slot.get(h.fw.id) ?? {};
        slot.set(h.fw.id, s);
        if (h.fw.from === n.id) s.sx = c;
        else s.ex = c;
      });
    });
  });

  // ---------------------------------------------------------------- band geometry: a centre curve, offset to a ribbon with an arrow head
  const bands: Band[] = FLOWS.map((fw, i) => {
    const w = wOf(fw);
    const s = slot.get(fw.id) ?? {};
    const down = dirDown(fw);
    const aGhost = ghostOf.get(fw.from) === true;
    const bGhost = ghostOf.get(fw.to) === true;
    const S = { x: s.sx ?? 0, y: aGhost ? yOf(fw.from) + 2 : down ? yOf(fw.from) + barH : yOf(fw.from) };
    const E = { x: s.ex ?? 0, y: bGhost ? yOf(fw.to) + 8 : down ? yOf(fw.to) : yOf(fw.to) + barH };
    // a chain of S-curves through waypoints: a band that skips levels hugs the outside of the nodes it passes
    const chain: Point[] = [[S.x, S.y]];
    const la = lv(fw.from);
    const lb = lv(fw.to);
    if (Math.abs(la - lb) > 1) {
      const mids: number[] = [];
      const step = lb > la ? 1 : -1;
      for (let l = la + step; l !== lb; l += step) mids.push(l);
      const edges = mids.flatMap((l) =>
        at(rows, l).map((n): [number, number] => [xOf(n.id) - bw(n.id) / 2, xOf(n.id) + bw(n.id) / 2]),
      );
      const rightEdge = Math.max(...edges.map((e) => e[1]), 0);
      const leftEdge = Math.min(...edges.map((e) => e[0]), W);
      const goRight = W - rightEdge >= leftEdge;
      const xw = goRight
        ? Math.min(W - w / 2 - 10, rightEdge + w / 2 + 20)
        : Math.max(w / 2 + 10, leftEdge - w / 2 - 20);
      mids.forEach((l) => chain.push([xw, at(levelY, l) + barH / 2]));
    }
    chain.push([E.x, E.y]);
    const pts: Point[] = [];
    const n = 14;
    for (let c = 0; c < chain.length - 1; c += 1) {
      const A = at(chain, c);
      const B = at(chain, c + 1);
      const dy = B[1] - A[1];
      const P: readonly Point[] = [A, [A[0], A[1] + dy * 0.5], [B[0], B[1] - dy * 0.5], B];
      const [p0, p1, p2, p3] = P as readonly [Point, Point, Point, Point];
      for (let j = c ? 1 : 0; j <= n; j += 1) {
        const t = j / n;
        const u = 1 - t;
        pts.push([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
    }
    return { fw, i, w, S, E, pts, down, poly: [], dense: [], bb: { x: 0, y: 0, width: 0, height: 0 } };
  });
  const ribbon = (bd: Band): string => {
    const { pts, w } = bd;
    const r = k.penFor(`band:${bd.fw.id}`).rnd;
    const j = (): number => (r() - 0.5) * 0.7;
    const hl = Math.min(12, Math.max(9, w * 0.55));
    const hw = w / 2 + Math.min(6, 3 + w * 0.12);
    // cut the body where the head begins
    let cut = pts.length - 1;
    let acc = 0;
    for (let q = pts.length - 1; q > 0; q -= 1) {
      acc += Math.hypot(at(pts, q)[0] - at(pts, q - 1)[0], at(pts, q)[1] - at(pts, q - 1)[1]);
      if (acc >= hl) {
        cut = q - 1;
        break;
      }
    }
    const norm = (q: number): Point => {
      const a = at(pts, Math.max(0, q - 1));
      const b = at(pts, Math.min(pts.length - 1, q + 1));
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const d = Math.hypot(dx, dy) || 1;
      return [-dy / d, dx / d];
    };
    const left: Point[] = [];
    const right: Point[] = [];
    for (let q = 0; q <= cut; q += 1) {
      const nn = norm(q);
      const p = at(pts, q);
      left.push([p[0] + (nn[0] * w) / 2 + (q ? j() : 0), p[1] + (nn[1] * w) / 2]);
      right.push([p[0] - (nn[0] * w) / 2 + (q ? j() : 0), p[1] - (nn[1] * w) / 2]);
    }
    const nc = norm(cut);
    const tip = at(pts, pts.length - 1);
    const pc = at(pts, cut);
    const hlft: Point = [pc[0] + nc[0] * hw, pc[1] + nc[1] * hw];
    const hrgt: Point = [pc[0] - nc[0] * hw, pc[1] - nc[1] * hw];
    const poly: Point[] = [...left, hlft, [tip[0], tip[1]], hrgt, ...right.reverse()];
    bd.poly = poly;
    return `${poly.map((p, q) => `${q ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join('')}Z`;
  };
  const bandFill = rgba(env.dark ? '#EDE6D3' : '#111111', env.dark ? 0.22 : 0.17);
  const bandParts = bands.map((bd) => {
    const part = k.part(bd.fw.id, {
      kind: 'fill',
      d: ribbon(bd),
      fill: bandFill,
      width: 1.9,
      tone: toneOf(bd.fw.f.tone),
      layer: 'shapes',
    });
    // draw-on: a clip that grows along the flow
    const cid = k.id(`amc${bd.i}`);
    const cp = k.el('clipPath', { id: cid }, k.defs);
    const minY = Math.min(bd.S.y, bd.E.y) - 6;
    const spanY = Math.abs(bd.E.y - bd.S.y) + 12;
    const cr = k.el('rect', { x: 0, y: minY, width: W, height: 0 }, cp);
    part.ink.setAttribute('clip-path', `url(#${cid})`);
    part.acc.setAttribute('clip-path', `url(#${cid})`);
    return {
      part,
      reveal(v: number) {
        const h = spanY * clamp(v);
        cr.setAttribute('height', String(f1(h)));
        cr.setAttribute('y', String(f1(bd.down ? minY : minY + spanY - h)));
      },
    };
  });
  const nodeParts = REAL.map((n) => {
    const w = bw(n.id);
    const part = k.part(n.id, {
      kind: 'fill',
      d: k.penFor(`node:${n.id}`).rect(xOf(n.id) - w / 2, yOf(n.id), w, barH, 3),
      tone: toneOf(n.tone),
      layer: 'top',
    });
    return { n, part, x: xOf(n.id) - w / 2, w };
  });

  // ---------------------------------------------------------------- obstacles and labels (every state at once)
  // My own placer (the pen's would let a label sit on its own band): candidates are scored against every band, bar and earlier label.
  const OB: Box[] = [];
  const BOB: Box[][] = bands.map((bd) => {
    const n = bd.pts.length;
    const list: Box[] = [];
    for (let q = 0; q < n; q += 1) {
      const a = at(bd.pts, Math.max(0, q - 1));
      const b = at(bd.pts, Math.min(n - 1, q + 1));
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const d = Math.hypot(dx, dy) || 1;
      const tx = Math.abs(dx / d);
      const ty = Math.abs(dy / d);
      const head = q > n - 5 ? 6 : 0;
      const hx = ty * (bd.w / 2 + head) + tx * 4 + 3.5;
      const hy = tx * (bd.w / 2 + head) + ty * 4 + 3.5;
      const p = at(bd.pts, q);
      list.push({ x: p[0] - hx, y: p[1] - hy, width: hx * 2, height: hy * 2 });
    }
    list.forEach((r) => OB.push(r));
    return list;
  });
  // exact outline of each ribbon (dense points) for a strict check that a label touches no band edge or fill
  bands.forEach((bd) => {
    const P = bd.poly;
    const dense: Point[] = [];
    for (let q = 0; q < P.length; q += 1) {
      const a = at(P, q);
      const b = at(P, (q + 1) % P.length);
      const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
      for (let j = 0; j < m; j += 1) dense.push([lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)]);
    }
    bd.dense = dense;
    const xsP = P.map((p) => p[0]);
    const ysP = P.map((p) => p[1]);
    const x0 = Math.min(...xsP);
    const y0 = Math.min(...ysP);
    bd.bb = { x: x0, y: y0, width: Math.max(...xsP) - x0, height: Math.max(...ysP) - y0 };
  });
  const touches = (r: Box): number => {
    let n = 0;
    bands.forEach((bd) => {
      if (overlap(r, { x: bd.bb.x - 4, y: bd.bb.y - 4, width: bd.bb.width + 8, height: bd.bb.height + 8 }) === 0)
        return;
      const rr = { x: r.x - 2, y: r.y - 1, width: r.width + 4, height: r.height + 2 };
      if (
        bd.dense.some((p) => p[0] >= rr.x && p[0] <= rr.x + rr.width && p[1] >= rr.y && p[1] <= rr.y + rr.height) ||
        inPoly(r.x + r.width / 2, r.y + r.height / 2, bd.poly)
      )
        n += 1;
    });
    return n;
  };
  // a label must not be cut off from what it names by another band: the line from its anchor to its centre crosses no band
  const linkPen = (ax: number, ay: number, r: Box, skip: number, t0 = 0): number => {
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    let pen = 0;
    for (let q = 1; q <= 6; q += 1) {
      const t = t0 + (1 - t0) * (q / 7);
      const px = ax + (cx - ax) * t;
      const py = ay + (cy - ay) * t;
      BOB.forEach((list, j) => {
        if (j !== skip && list.some((rc) => insideBox(px, py, rc))) pen += 1;
      });
    }
    return pen;
  };
  nodeParts.forEach((np) => OB.push({ x: np.x - 3, y: yOf(np.n.id) - 3, width: np.w + 6, height: barH + 6 }));
  const Hplate = Math.max(Hneed, 230);
  // Make every label first (so each one's size is known), then try several orders of placing them and keep the least crowded.
  const geoOf = new Map<Label, Geo>();
  const mk = (str: string, o: TextOptions): Label => {
    const lab = k.text('labels', str, o);
    lab.move(0, 0, 'start');
    const b0 = lab.box();
    geoOf.set(lab, { w: b0.width, h: b0.height, dx: b0.x, dy: b0.y });
    return lab;
  };
  const geo = (lab: Label): Geo => {
    const g = geoOf.get(lab);
    if (!g) throw new Error('a label was not measured');
    return g;
  };
  const rectOf = (lab: Label, x: number, yc: number, anchor: Anchor): Box => {
    const g = geo(lab);
    const base = yc - lab.height / 2 + lab.ascent;
    const left = (anchor === 'start' ? x : anchor === 'end' ? x - g.w : x - g.w / 2) + g.dx;
    return { x: left - 2, y: base + g.dy - 1, width: g.w + 4, height: g.h + 2 };
  };
  const nlab: NodeLab[] = nodeParts.map((np) => {
    const lab = mk(np.n.label, { x: 0, y: 0, size: 16, maxW: 120, lines: 3, min: 14, tone: 'faint' });
    const nar = mk(np.n.label, { x: 0, y: 0, size: 16, maxW: 76, lines: 5, min: 14, tone: 'faint' }); // for a crowded row of nodes
    return { n: np.n, np, lab, vars: [lab, nar] };
  });
  const unit = pic.unit;
  const figureText = (fw: AFlow): string =>
    fw.f.value === undefined ? '' : `${fmt(fw.f.value)}${unit ? ` ${unit}` : ''}`;
  const flab: FlowLab[] = bands.map((bd) => {
    const f = bd.fw.f;
    const vlab = hasNums
      ? mk(figureText(bd.fw), { x: 0, y: 0, size: 18, weight: 700, font: 'serif', tone: 'faint' })
      : null;
    if (!f.label && !vlab) return { bd, lab: null, vars: [], vlab: null, comb: null };
    const lab = mk(f.label ?? ' ', { x: 0, y: 0, size: 14.5, maxW: 100, lines: 5, min: 14, tone: 'faint' });
    const alt = mk(f.label ?? ' ', { x: 0, y: 0, size: 14.5, maxW: 190, lines: 3, min: 14, tone: 'faint' });
    const nar = mk(f.label ?? ' ', { x: 0, y: 0, size: 14.5, maxW: 74, lines: 6, min: 14, tone: 'faint' }); // for a narrow gap between bands
    // with numbers: the figure and the words as one label too, for when two labels per band do not fit
    const comb =
      vlab && f.label
        ? mk(`${figureText(bd.fw)}: ${f.label}`, { x: 0, y: 0, size: 15, maxW: 130, lines: 5, min: 14, tone: 'faint' })
        : null;
    return { bd, lab, vars: [lab, alt, nar], vlab, comb };
  });
  const nodeCands = (np: NodeLab['np'], lab: Label): Cand[] => {
    const id = np.n.id;
    const cx = xOf(id);
    const yc = yOf(id) + barH / 2;
    const h = lab.height;
    const first = lv(id) === 0;
    const last = lv(id) === L - 1 && L > 1;
    const above: Cand[] = [];
    const below: Cand[] = [];
    const right: Cand[] = [];
    const left: Cand[] = [];
    [0, 1, 2].forEach((q) => {
      [1, -1].forEach((sg) => {
        above.push([cx + sg * q * 28, yOf(id) - 6 - h / 2, 'middle', q * 1.5]);
        below.push([cx + sg * q * 28, yOf(id) + barH + 6 + h / 2, 'middle', q * 1.5]);
      });
    });
    [0, -12, 12, -24, 24, -36, 36].forEach((d) => {
      right.push([np.x + np.w + 6, yc + d, 'start', Math.abs(d) / 6]);
      left.push([np.x - 6, yc + d, 'end', Math.abs(d) / 6]);
    });
    const order = first
      ? [above, right, left, below]
      : last
        ? [below, right, left, above]
        : cx > 180
          ? [left, right, below, above]
          : [right, left, below, above];
    return order.flat().map((c): Cand => [c[0], c[1], c[2], c[3], np.x + np.w / 2, yc, -1]);
  };
  const T = [0.5, 0.58, 0.42, 0.66, 0.34, 0.74, 0.26, 0.82, 0.18];
  const bandCands = (bd: Band, lab: Label): Cand[] => {
    const n = bd.pts.length;
    const out: Cand[] = [];
    const h = lab.height;
    [7, 14, 24, 38].forEach((gap, gi) =>
      T.forEach((t) => {
        const p = at(bd.pts, Math.max(0, Math.min(n - 1, Math.round(t * (n - 1)))));
        const c = Math.abs(t - 0.5) * 18 + gi * 6;
        out.push(
          [p[0] + bd.w / 2 + gap, p[1], 'start', c, p[0], p[1], bd.i],
          [p[0] - bd.w / 2 - gap, p[1], 'end', c + 1, p[0], p[1], bd.i],
        );
        out.push(
          [p[0], p[1] - bd.w / 2 - gap - h / 2, 'middle', c + 2, p[0], p[1], bd.i],
          [p[0], p[1] + bd.w / 2 + gap + h / 2, 'middle', c + 3, p[0], p[1], bd.i],
        );
      }),
    );
    return out;
  };
  type Item = { readonly kind: 'node'; readonly it: NodeLab } | { readonly kind: 'flow'; readonly it: FlowLab };
  const run = (
    order: readonly Item[],
  ): {
    total: number;
    pl: Map<Label, Placed>;
    chosen: Map<NodeLab | FlowLab, Label>;
    combSet: Set<FlowLab>;
  } => {
    const obs = OB.slice();
    let total = 0;
    const pl = new Map<Label, Placed>();
    const chosen = new Map<NodeLab | FlowLab, Label>();
    const combSet = new Set<FlowLab>();
    const place = (lab: Label, cands: readonly Cand[], dry = false): Placed => {
      let best: Placed | null = null;
      const cut = (lab.el.textContent ?? '').includes('…'); // a cut-off label loses words: last resort
      for (const [x, yc, anchor, cost, ax, ay, skip] of cands) {
        const r = rectOf(lab, x, yc, anchor);
        let sc = r.x < 3 || r.y < 3 || r.x + r.width > W - 3 || r.y + r.height > Hplate - 22 ? 1e5 : 0;
        let ov = 0;
        let nOv = 0;
        for (const o of obs) {
          const a = overlap(r, o);
          if (a > 0) {
            ov += a;
            nOv += 1;
          }
        }
        sc += nOv ? 300 + nOv * 40 + ov * 3 : 0;
        const tt = touches(r);
        const lp =
          ax !== undefined && ay !== undefined && skip !== undefined
            ? linkPen(ax, ay, r, skip, skip === -1 ? 0.45 : 0)
            : 0;
        sc = sc + tt * 500 + cost + lp * 400 + (cut ? 2000 : 0);
        if (!best || sc < best.sc) best = { sc, x, yc, anchor, r };
        if (sc <= cost) break;
      }
      if (!best) throw new Error('a label has no candidate place');
      obs.push(best.r);
      if (!dry) total += best.sc;
      pl.set(lab, best);
      return best;
    };
    /** The wording that fits best on its own against what is placed, tried one at a time. */
    const bestWording = (
      vars: readonly Label[],
      cands: (v: Label) => readonly Cand[],
      step: number,
    ): { v: Label; r: Placed; sc: number } => {
      let win: { v: Label; r: Placed; sc: number } | undefined;
      for (const [vi, v] of vars.entries()) {
        const r = place(v, cands(v), true);
        obs.pop();
        pl.delete(v);
        const sc = r.sc + vi * step;
        if (!win || sc < win.sc) win = { v, r, sc };
      }
      if (!win) throw new Error('a label has no wording');
      return win;
    };
    order.forEach((entry) => {
      if (entry.kind === 'node') {
        const it = entry.it;
        // the roomy wording first; the narrow one when it fits better
        const win = bestWording(it.vars, (v) => nodeCands(it.np, v), 6);
        pl.set(win.v, win.r);
        obs.push(win.r.r);
        total += win.r.sc;
        chosen.set(it, win.v);
        return;
      }
      const it = entry.it;
      if (!it.lab) return;
      const { bd, vlab, lab } = it;
      if (!vlab) {
        // try each wording (wide, tall, narrow) on its own against what is already placed; keep the one that fits best
        const win = bestWording(it.vars, (v) => bandCands(bd, v), 0.2);
        pl.set(win.v, win.r);
        obs.push(win.r.r);
        total += win.r.sc;
        chosen.set(it, win.v);
        return;
      }
      // the figure and its words as two labels (the usual look), or as one label when two do not fit
      const n0 = obs.length;
      const pair = (): { sc: number; put: readonly (readonly [Label, Placed])[] } => {
        const vb = place(vlab, bandCands(bd, vlab), true);
        const g = geo(vlab);
        const vx = vb.anchor === 'start' ? vb.x : vb.x - g.w;
        const vy = vb.yc;
        const lb = place(
          lab,
          [
            [vx + g.w / 2, vy + g.h / 2 + 1 + lab.height / 2, 'middle', 0],
            [vx + g.w / 2, vy - g.h / 2 - 1 - lab.height / 2, 'middle', 1],
            [vx + g.w + 6, vy, 'start', 2],
            [vx - 6, vy, 'end', 3],
            ...bandCands(bd, lab).map((c): Cand => [c[0], c[1], c[2], c[3] + 40, c[4], c[5], c[6]]),
          ],
          true,
        );
        obs.length = n0;
        pl.delete(vlab);
        pl.delete(lab);
        return {
          sc: vb.sc + lb.sc,
          put: [
            [vlab, vb],
            [lab, lb],
          ],
        };
      };
      const A = pair();
      let B: { sc: number; put: readonly (readonly [Label, Placed])[] } | null = null;
      if (it.comb && A.sc >= 300) {
        const cb = place(it.comb, bandCands(bd, it.comb), true);
        obs.length = n0;
        pl.delete(it.comb);
        B = { sc: cb.sc + 6, put: [[it.comb, cb]] };
      }
      const win = B && B.sc < A.sc ? B : A;
      win.put.forEach(([l, b]) => {
        pl.set(l, b);
        obs.push(b.r);
      });
      total += win.sc;
      if (win === B) combSet.add(it);
    });
    return { total, pl, chosen, combSet };
  };
  const rnd = k.penFor('labels').rnd;
  const base: Item[] = [
    ...nlab.map((it): Item => ({ kind: 'node', it })),
    ...flab.map((it): Item => ({ kind: 'flow', it })),
  ];
  const nodesFirst = base.filter((e) => e.kind === 'node');
  const flowsOnly = base.filter((e) => e.kind === 'flow');
  const orders: Item[][] = [
    base,
    [...flowsOnly, ...nodesFirst],
    [...nodesFirst, ...flowsOnly.slice().reverse()],
    [...flowsOnly.slice().reverse(), ...nodesFirst],
  ];
  for (let q = 0; q < 10; q += 1) orders.push(base.slice().sort(() => rnd() - 0.5));
  let bestRun: ReturnType<typeof run> | null = null;
  for (const o of orders) {
    const r = run(o);
    if (!bestRun || r.total < bestRun.total) bestRun = r;
    if (r.total === 0) break;
  }
  if (!bestRun) throw new Error('no placement of the labels');
  const chosenRun = bestRun;
  chosenRun.pl.forEach((p, lab) => lab.move(p.x, p.yc - lab.height / 2 + lab.ascent, p.anchor));
  const nlabs = nlab.map((it) => {
    const lab = chosenRun.chosen.get(it) ?? it.lab;
    it.vars.forEach((l) => {
      if (l !== lab) l.el.remove();
    });
    return { n: it.n, lab, sw: k.swipe(lab.box()) };
  });
  const flabs = flab.map((it) => {
    const { bd } = it;
    let vlab = it.vlab;
    if (!it.lab) return { bd, lab: null as Label | null, vlab: null as Label | null, sw: null as Swipe | null };
    const useComb = chosenRun.combSet.has(it);
    const lab = useComb && it.comb ? it.comb : (chosenRun.chosen.get(it) ?? it.lab);
    it.vars.forEach((l) => {
      if (l !== lab) l.el.remove();
    });
    if (it.comb && it.comb !== lab) it.comb.el.remove();
    if (useComb) {
      vlab?.el.remove();
      vlab = null;
    }
    const bx = lab.box();
    const vb = vlab ? vlab.box() : null;
    const sw = k.swipe(
      vb
        ? {
            x: Math.min(bx.x, vb.x),
            y: Math.min(bx.y, vb.y),
            width: Math.max(bx.x + bx.width, vb.x + vb.width) - Math.min(bx.x, vb.x),
            height: Math.max(bx.y + bx.height, vb.y + vb.height) - Math.min(bx.y, vb.y),
          }
        : bx,
    );
    return { bd, lab, vlab, sw };
  });
  const H = k.finish(Math.max(Hneed, 230));
  // the sketch note: bottom right, kept clear of every label, band and bar; if it cannot be, it moves to the caption
  let noteCaption: string | null = null;
  if (isSketch(pic)) {
    const bars = nodeParts.map((np) => ({ x: np.x - 2, y: yOf(np.n.id) - 2, width: np.w + 4, height: barH + 4 }));
    const lbls = [
      ...nlabs.map((q) => q.lab),
      ...flabs.flatMap((q) => [q.lab, q.vlab]).filter((l): l is Label => l !== null),
    ];
    noteCaption = sketchNote(k, [...lbls, ...bars], H, pic, {
      x: W - 8,
      anchor: 'end',
      bad: (b) => touches(b) > 0,
    }).caption;
  }
  // how many labels found no clear spot (the wrapper then asks for more height between the levels)
  const hard = [...chosenRun.pl.values()].filter((p) => p.sc >= 300).length;
  const flowIds = FLOWS.map((fw) => fw.id);

  const drawing: StyledDrawing = {
    height: H,
    caption: noteCaption ?? pic.caption,
    update(w: Tween) {
      const R = tl.reachedAt(w, N);
      const litF = (id: string): number => tl.blend(w, (s) => (at(tl.info, s).lit.has(id) ? 1 : 0));
      const nodeLv = REAL.map(() => 0);
      bands.forEach((bd, i) => {
        const level = clamp(R - i);
        const fc = tl.blend(w, focusFn(tl.info, flowIds, i)) * (level > 0 ? 1 : 0);
        const bp = at(bandParts, i);
        bp.part.set(level > 0 ? 1 : 0, fc);
        bp.part.ghost.setAttribute('opacity', level >= 0.999 ? '0' : '1');
        bp.reveal(ease(level));
        const fl = at(flabs, i);
        const tone = level < 0.5 ? 'faint' : fc > 0.5 ? 'acc' : 'ink';
        fl.lab?.tone(tone);
        fl.vlab?.tone(tone);
        fl.sw?.set(fc * clamp(level * 2 - 0.6));
        [bd.fw.f.from, bd.fw.f.to].forEach((id) => {
          const ix = REAL.findIndex((n) => n.id === id);
          if (ix >= 0) nodeLv[ix] = Math.max(at(nodeLv, ix), level);
        });
      });
      nodeParts.forEach((np, i) => {
        const lf = litF(np.n.id);
        const level = Math.max(lf, at(nodeLv, i));
        np.part.set(level, lf);
        const nl = at(nlabs, i);
        nl.lab.tone(level < 0.4 ? 'faint' : lf > 0.5 ? 'acc' : 'ink');
        nl.sw.set(lf * level);
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
  return { drawing, hard };
}

/**
 * Amounts: bands whose width is the amount, flowing down from node to node (a `back` flow climbs up the side), drawn on as
 * the story reaches them. With a figure on every flow the widths follow the figures and each band's number is written
 * beside it; with none the plate is a sketch. Labels are placed against every band, bar and earlier label (several
 * wordings each, a combined "figure: words" when two do not fit), and when one finds no clear spot the picture is drawn
 * again with more height between the levels. (Round 6's `MIXKINDS.amounts`; the prototype's dots that ran down the band
 * in focus are left out.)
 */
export function drawAmounts(svg: SVGSVGElement, pic: AmountsPicture, states: StateList, env: DrawEnv): StyledDrawing {
  let result = build(svg, pic, states, env, 0);
  for (let extra = 24; result.hard > 0 && extra <= 120; extra += 24) {
    svg.replaceChildren();
    const next = build(svg, pic, states, env, extra);
    if (next.hard === 0) return next.drawing;
    if (next.hard > result.hard) {
      svg.replaceChildren();
      return build(svg, pic, states, env, extra - 24).drawing;
    }
    result = next;
  }
  return result.drawing;
}
