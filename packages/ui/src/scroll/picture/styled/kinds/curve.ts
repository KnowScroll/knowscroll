import { at, clamp, ease, f1, lerp } from '../util';
import { catmull, startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, Point, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { focusFn, toneOf, type PictureOf } from './common';
import { sketchNote } from './layout';
import { coarse } from './plot';
import { makePlacer, type Anchor, type Pick, type Spot } from './placer';

type CurvePicture = PictureOf<'curve'>;
type CurveShape = CurvePicture['curves'][number]['shape'];

// ---------------------------------------------------------------------------------------------------------------- the shapes

/** Named shapes: y (0 to 1, up) for x (0 to 1). */
const SHAPES: Readonly<Record<Exclude<CurveShape, 'spike'>, (x: number) => number>> = {
  line: (x) => 0.1 + 0.8 * x,
  flat: () => 0.25,
  rise: (x) => 0.06 + 0.88 * x * x,
  log: (x) => 0.06 + 0.88 * (Math.log(1 + 9 * x) / Math.log(10)),
  's-curve': (x) => 0.08 + 0.84 / (1 + Math.exp(-10 * (x - 0.5))),
  hill: (x) => 0.08 + 0.86 * Math.exp(-(((x - 0.5) / 0.2) ** 2)),
  bowl: (x) => 0.08 + 0.86 * (2 * x - 1) ** 2,
  fall: (x) => 0.08 + 0.86 * Math.exp(-3.2 * x),
};

/** A spike: rest, a small climb to threshold, the jump, the fall, a dip below rest, the return. */
const SPIKE: readonly Point[] = [
  [0, 0.34],
  [0.22, 0.34],
  [0.3, 0.46],
  [0.35, 0.64],
  [0.41, 0.96],
  [0.45, 0.88],
  [0.53, 0.56],
  [0.6, 0.33],
  [0.68, 0.2],
  [0.76, 0.21],
  [0.86, 0.3],
  [0.95, 0.34],
  [1, 0.34],
];

/** A smooth path through the points (Catmull-Rom in y, x kept linear in each piece so the curve stays a function of x). */
function spline(pts: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = at(pts, Math.max(0, i - 1));
    const p1 = at(pts, i);
    const p2 = at(pts, i + 1);
    const p3 = at(pts, Math.min(pts.length - 1, i + 2));
    const n = Math.max(4, Math.round((p2[0] - p1[0]) * 70));
    for (let s = 0; s < n; s += 1) {
      const t = s / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([lerp(p1[0], p2[0], t), clamp(cr(p0[1], p1[1], p2[1], p3[1]), 0, 1)]);
    }
  }
  out.push(at(pts, pts.length - 1));
  return out;
}

/** A dense polyline (x, y from 0 to 1) of a named shape. */
export function curveShapePoints(shape: CurveShape): Point[] {
  if (shape === 'spike') return spline(SPIKE);
  const f = SHAPES[shape];
  return Array.from({ length: 81 }, (_, i): Point => [i / 80, f(i / 80)]);
}

// -------------------------------------------------------------------------------------------------------------------- drawer

interface PlotCurve {
  readonly id: string;
  readonly raw: readonly Point[];
  readonly px: [number, number][];
  /** The pixel point and the fraction of the way along the arc at a data x. */
  at(x: number): { readonly x: number; readonly y: number; readonly f: number };
  readonly part: Part;
}

interface Hop {
  readonly A: Point;
  readonly B: Point;
  readonly C: Point;
  readonly len: number;
}

interface ItemGeo {
  readonly kind: 'at' | 'span' | 'hops';
  readonly cv: PlotCurve;
  readonly part: Part;
  readonly start: number;
  readonly end: number;
  readonly anchors: Anchor[];
  readonly segs: readonly Hop[];
  readonly dots: readonly SVGCircleElement[];
  readonly totalLen: number;
}

interface PlotLine {
  readonly id: string;
  readonly g: SVGGElement;
  readonly ghost: SVGPathElement;
  readonly ink: SVGPathElement;
  readonly spec: CurvePicture['lines'][number];
  lab: Label | null;
}

const bez = (s: Hop, t: number): Point => {
  const u = 1 - t;
  return [u * u * s.A[0] + 2 * u * t * s.C[0] + t * t * s.B[0], u * u * s.A[1] + 2 * u * t * s.C[1] + t * t * s.B[1]];
};

/**
 * Curve: a quantity along something. The axes are two hand-inked arrows; each curve is a named shape drawn through a small
 * hand wobble that is the same on every frame; items are a marked point, a stretch drawn thick or a ball's hops, each with
 * its label placed where it hits nothing and a pencil leader when it is far from what it names; reference lines are
 * dashed levels or drop lines that ink in with the item they belong to. `reveal: 'follow'` inks a curve only as far as the
 * items reached, and a ball travels the curve from item to item as the reader goes on. Always a sketch: the plate says so.
 * (Round 5's `MIXKINDS.curve`, round 6's lettering. Positions are the product's whole steps, 0 to 10, divided by ten; the
 * curves and lines of a picture can be named by a linked phrase and lit by a state, as the items can.)
 */
export function drawCurve(svg: SVGSVGElement, pic: CurvePicture, states: StateList, env: DrawEnv): StyledDrawing {
  const items = pic.items;
  const N = items.length;
  const follow = pic.reveal === 'follow';
  const H = 344;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
    H,
  });
  const pal = k.pal;
  const tl = makeTimeline(states);
  const ids = items.map((it) => it.id);
  k.finish(H);

  // ---- plot box
  const PX0 = 30;
  const PX1 = 346;
  const PY0 = 38;
  const PY1 = H - 50;
  const mx = (x: number): number => PX0 + 8 + x * (PX1 - PX0 - 20);
  const my = (y: number): number => PY1 - 8 - y * (PY1 - PY0 - 18);
  const pl = makePlacer(k, H, 3);

  // ---- axes (always ink, hand-drawn arrows)
  const pn = k.penFor('axes');
  const arrows = [
    pn.arrow(
      [
        [PX0, PY1],
        [PX1 + 2, PY1],
      ],
      { head: 9 },
    ),
    pn.arrow(
      [
        [PX0, PY1],
        [PX0, PY0 - 6],
      ],
      { head: 9 },
    ),
  ];
  for (const a of arrows) {
    k.el(
      'path',
      { d: a.shaft, fill: 'none', stroke: pal.ink2, 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      k.layer('shapes'),
    );
    k.el(
      'path',
      {
        d: a.head,
        fill: 'none',
        stroke: pal.ink2,
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      k.layer('shapes'),
    );
  }
  pl.push({ x: PX0 - 5, y: PY0 - 8, width: 10, height: PY1 - PY0 + 14 });
  pl.push({ x: PX0 - 5, y: PY1 - 5, width: PX1 - PX0 + 12, height: 10 });
  pl.push({ x: 0, y: PY1 + 7, width: 360, height: H - PY1 });
  const ylab = k.text('labels', pic.y.label, {
    x: 8,
    y: 22 + (k.ts - 1) * 15,
    size: 16,
    anchor: 'start',
    tone: 'ink2',
    maxW: 200,
    lines: 1,
  });
  const xlab = k.text('labels', pic.x.label, {
    x: PX1,
    y: PY1 + 22,
    size: 16,
    anchor: 'end',
    tone: 'ink2',
    maxW: 260,
    lines: 1,
  });
  for (const l of [ylab, xlab]) {
    const b = l.box();
    pl.push({ x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 });
  }
  // always a sketch: the note goes under the x label if it clears it, else into the caption
  const note = sketchNote(k, [xlab, ylab], H, pic);
  if (note.lab) {
    const b = note.lab.box();
    pl.push({ x: b.x, y: b.y, width: b.width, height: b.height });
  }

  // ---- curves
  const curves: PlotCurve[] = pic.curves.map((c) => {
    const raw = curveShapePoints(c.shape);
    const px = raw.map(([x, y]): [number, number] => [mx(x), my(y)]);
    // a hand-drawn wobble that is the same on every frame (low-frequency, tiny)
    const r = k.penFor(`cw${c.id}`).rnd;
    const ph = [r() * 6, r() * 6, r() * 6] as const;
    px.forEach((q, i) => {
      q[1] += Math.sin(i * 0.31 + ph[0]) * 0.55 + Math.sin(i * 0.13 + ph[1]) * 0.6;
    });
    const cum = [0];
    for (let i = 1; i < px.length; i += 1) {
      const a = at(px, i - 1);
      const b = at(px, i);
      cum.push(at(cum, i - 1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = at(cum, cum.length - 1);
    const atX = (x: number): { x: number; y: number; f: number } => {
      let i = 0;
      while (i < raw.length - 2 && at(raw, i + 1)[0] < x) i += 1;
      const a = at(raw, i);
      const b = at(raw, i + 1);
      const t = b[0] === a[0] ? 0 : clamp((x - a[0]) / (b[0] - a[0]));
      const pa = at(px, i);
      const pb = at(px, i + 1);
      return {
        x: lerp(pa[0], pb[0], t),
        y: lerp(pa[1], pb[1], t),
        f: lerp(at(cum, i), at(cum, i + 1), t) / total,
      };
    };
    const part = k.part(c.id, {
      kind: 'line',
      d: catmull(px, false),
      width: 2.6,
      tone: toneOf(c.tone),
      level: follow ? 0 : 1,
    });
    pl.blockPoly(px, 5);
    return { id: c.id, raw, px, at: atX, part };
  });
  const firstCurve = at(curves, 0);
  const curveById = (id: string | undefined): PlotCurve => curves.find((q) => q.id === id) ?? firstCurve;

  // ---- reference lines
  const lines: PlotLine[] = pic.lines.map((l) => {
    const g = k.el('g', { 'data-part': l.id }, k.layer('shapes'));
    let d: string;
    if (l.axis === 'x') {
      const q = firstCurve.at(coarse(l.at));
      d = `M${f1(q.x)} ${PY1}L${f1(q.x)} ${f1(q.y + 7)}`;
      pl.push({ x: q.x - 4, y: q.y, width: 8, height: PY1 - q.y + 8 });
    } else {
      const y = my(coarse(l.at));
      d = `M${PX0 + 3} ${f1(y)}L${PX1 - 2} ${f1(y)}`;
      pl.push({ x: PX0, y: y - 4, width: PX1 - PX0, height: 8 });
    }
    const dashed = { fill: 'none', 'stroke-width': 1.8, 'stroke-dasharray': '4 5', 'stroke-linecap': 'round' } as const;
    const ghost = k.el('path', { d, ...dashed, stroke: pal.pencil }, g);
    const ink = k.el('path', { d, ...dashed, stroke: pal.ink2, opacity: 0 }, g);
    return { id: l.id, g, ghost, ink, spec: l, lab: null };
  });

  // ---- items
  const geo: ItemGeo[] = items.map((it): ItemGeo => {
    const cv = curveById(it.curve);
    const id = it.id;
    const pg = k.penFor(id);
    const tone = toneOf(it.tone);
    if (it.hops !== undefined) {
      const xs = it.hops.map(coarse);
      const pts = xs.map((x): Point => {
        const q = cv.at(x);
        return [q.x, q.y];
      });
      const segs: Hop[] = [];
      const first = at(pts, 0);
      let d = `M${f1(first[0])} ${f1(first[1])}`;
      const r = pg.rnd;
      for (let j = 0; j < pts.length - 1; j += 1) {
        const A = at(pts, j);
        const B = at(pts, j + 1);
        const dx = Math.abs(B[0] - A[0]);
        const lift = dx < 28 ? 2.5 : clamp(dx * 0.3, 8, 36);
        const C: Point = [
          (A[0] + B[0]) / 2 + (r() - 0.5) * 2,
          Math.max(PY0 + 4, (A[1] + B[1]) / 2 - lift + (r() - 0.5) * 2),
        ];
        d += `Q${f1(C[0])} ${f1(C[1])} ${f1(B[0])} ${f1(B[1])}`;
        segs.push({ A, B, C, len: Math.hypot(B[0] - A[0], B[1] - A[1]) + lift });
      }
      const part = k.part(id, { kind: 'line', d, width: 2.4, tone });
      const dots = pts.map(([x, y]) =>
        k.el(
          'circle',
          { cx: f1(x), cy: f1(y), r: 3.6, fill: pal.ink, stroke: pal.paper, 'stroke-width': 1.2, opacity: 0 },
          part.g,
        ),
      );
      const anchors: Anchor[] = segs.map((s) => {
        const m = bez(s, 0.5);
        return { x: m[0], y: m[1], pad: 8 };
      });
      for (const s of segs) for (let t = 0; t <= 1.001; t += 0.1) pl.blockPt(...bez(s, t), 6);
      for (const [x, y] of pts) pl.blockPt(x, y, 8);
      return {
        kind: 'hops',
        cv,
        part,
        segs,
        dots,
        totalLen: segs.reduce((s, q) => s + q.len, 0),
        start: at(xs, 0),
        end: at(xs, xs.length - 1),
        anchors,
      };
    }
    if (it.span !== undefined) {
      const a = coarse(Math.min(it.span.from, it.span.to));
      const b = coarse(Math.max(it.span.from, it.span.to));
      const sub = cv.raw.flatMap(([x], i2) => (x >= a && x <= b ? [at(cv.px, i2)] : []));
      const qa = cv.at(a);
      const qb = cv.at(b);
      const pts: Point[] = [[qa.x, qa.y], ...sub, [qb.x, qb.y]];
      const part = k.part(id, { kind: 'line', d: catmull(pts, false), width: 4.6, tone });
      pl.blockPoly(pts, 7);
      const lens = [0];
      for (let j = 1; j < pts.length; j += 1) {
        const p0 = at(pts, j - 1);
        const p1 = at(pts, j);
        lens.push(at(lens, j - 1) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
      }
      const anchors: Anchor[] = [0.5, 0.25, 0.75, 0.1, 0.9].map((f) => {
        const L = at(lens, lens.length - 1) * f;
        let j = 0;
        while (j < lens.length - 2 && at(lens, j + 1) < L) j += 1;
        const t = (L - at(lens, j)) / (at(lens, j + 1) - at(lens, j) || 1);
        const p0 = at(pts, j);
        const p1 = at(pts, j + 1);
        return { x: lerp(p0[0], p1[0], t), y: lerp(p0[1], p1[1], t), pad: 8 };
      });
      return { kind: 'span', cv, part, segs: [], dots: [], totalLen: 0, start: a, end: b, anchors };
    }
    const x = coarse(it.at ?? 0);
    const q = cv.at(x);
    const part = k.part(id, { kind: 'fill', d: pg.circle(q.x, q.y, 6.2, 0.5), tone, width: 2.2 });
    pl.blockPt(q.x, q.y, 11);
    return {
      kind: 'at',
      cv,
      part,
      segs: [],
      dots: [],
      totalLen: 0,
      start: x,
      end: x,
      anchors: [{ x: q.x, y: q.y, pad: 9 }],
    };
  });

  // ---- the ball
  const ball = k.el(
    'circle',
    { r: 6.6, fill: pal.acc, stroke: pal.ink, 'stroke-width': 2.2, opacity: 0 },
    k.layer('top'),
  );

  const cutLines: string[] = [];
  const cut = (lab: Label): boolean => (lab.el.textContent ?? '').includes('…');
  // ---- labels of the curves (written from the start), of the reference lines, then of the items
  const curveLabs: { readonly lab: Label; readonly cv: PlotCurve; readonly spec: CurvePicture['curves'][number] }[] =
    [];
  pic.curves.forEach((spec, ci) => {
    if (spec.label === undefined) return;
    const cv = at(curves, ci);
    const anchors: Anchor[] = [0.92, 0.78, 0.62, 0.46, 0.3, 0.14].map((x) => {
      const q = cv.at(x);
      return { x: q.x, y: q.y, pad: 8 };
    });
    const pk = pl.place1(spec.label, anchors, spec.id, 15);
    pl.commit(pk.lab, pk);
    if (cut(pk.lab)) cutLines.push(spec.label);
    curveLabs.push({ lab: pk.lab, cv, spec });
    pl.leader(`cv${spec.id}`, pk, pk.lab);
  });
  for (const ln of lines) {
    const l = ln.spec;
    if (l.axis === 'y') {
      const y = my(coarse(l.at));
      const spots: Spot[] = [];
      for (const gap of [9, 13])
        for (const side of ['r', 'l'] as const)
          for (const vert of ['above', 'below'] as const)
            spots.push({
              x: side === 'r' ? PX1 - 4 : PX0 + 12,
              an: side === 'r' ? 'end' : 'start',
              y: (h, asc) => (vert === 'above' ? y - gap - h + asc : y + gap + asc),
            });
      const usual = spots.length; // the usual spots: the two ends, above or below the line
      // wide lettering: the ends may be taken, so the label may also sit anywhere along its line, above or below
      for (const gap of [22, 32])
        for (const side of ['r', 'l'] as const)
          for (const vert of ['above', 'below'] as const)
            spots.push({
              x: side === 'r' ? PX1 - 4 : PX0 + 12,
              an: side === 'r' ? 'end' : 'start',
              y: (h, asc) => (vert === 'above' ? y - gap - h + asc : y + gap + asc),
            });
      for (const gap of [9, 22])
        for (const f of [0.5, 0.35, 0.65, 0.2, 0.8])
          for (const vert of ['above', 'below'] as const)
            spots.push({
              x: PX0 + 8 + f * (PX1 - PX0 - 16),
              an: 'middle',
              y: (h, asc) => (vert === 'above' ? y - gap - h + asc : y + gap + asc),
            });
      const tryV = (maxW: number, lines2: number, cs: readonly Spot[]) => {
        const lab = k.text('labels', l.label, {
          x: 0,
          y: 0,
          size: 15,
          anchor: 'middle',
          tone: 'faint',
          maxW,
          lines: lines2,
          min: 14,
        });
        const r = pl.putLabel(lab, [], undefined, cs);
        return { lab, r, clean: r.score - (cut(lab) ? 1e4 : 0) < 8000, cut: cut(lab) };
      };
      // 1. the old way (usual spots, one line, cut if it must: it never crowded the items); 2. the usual spots with the label
      //    whole in two lines; 3. everywhere, any shape, whole words first
      const tries: ReturnType<typeof tryV>[] = [];
      let won: ReturnType<typeof tryV> | null = null;
      const first = tryV(170, 1, spots.slice(0, usual));
      if (first.clean) won = first;
      else tries.push(first);
      if (!won) {
        const v = tryV(150, 2, spots.slice(0, usual));
        if (v.clean && !v.cut) won = v;
        else tries.push(v);
      }
      if (!won) {
        let win: ReturnType<typeof tryV> | null = null;
        for (const [vi, [mw, nl]] of (
          [
            [250, 1],
            [150, 2],
            [110, 3],
          ] as const
        ).entries()) {
          const v = tryV(mw, nl, spots);
          v.r.score += vi * 4 + (v.cut ? 1e4 : 0);
          if (!win || v.r.score < win.r.score) {
            win?.lab.el.remove();
            win = v;
          } else v.lab.el.remove();
        }
        won = win;
      }
      for (const v of tries) if (v !== won) v.lab.el.remove();
      if (won) {
        ln.lab = won.lab;
        pl.commit(won.lab, won.r);
        if (won.cut) cutLines.push(l.label); // a cut label goes whole into the caption
      }
    } else {
      const q = firstCurve.at(coarse(l.at));
      const lab = k.text('labels', l.label, {
        x: 0,
        y: 0,
        size: 15,
        anchor: 'middle',
        tone: 'faint',
        maxW: 112,
        lines: 2,
        min: 14,
      });
      const anchors: Anchor[] = [
        { x: q.x, y: q.y - 8, pad: 5, d: ['above', 'left', 'right'] },
        { x: q.x, y: PY1 - 16, pad: 5, d: ['right', 'left'] },
      ];
      pl.commit(lab, pl.putLabel(lab, anchors, ['above', 'left', 'right']));
      ln.lab = lab;
    }
  }
  const picks: Pick[] = [];
  const place = (i: number): Pick => pl.place1(at(items, i).label, at(geo, i).anchors, at(items, i).id, 16.5);
  items.forEach((_, i) => {
    const pk = place(i);
    pl.commit(pk.lab, pk);
    picks.push(pk);
  });
  pl.refine(picks, place);
  const labs = picks.map((p) => p.lab);
  // a label that could not be written whole goes whole into the caption
  picks.forEach((p, i) => {
    if (cut(p.lab)) cutLines.push(at(items, i).label);
  });
  const leaders = picks.map((pk, i) => pl.leader(at(ids, i), pk, pk.lab));
  const swipes: Swipe[] = labs.map((l) => k.swipe(l.box()));

  // ---- state per frame
  const ballAt = (p: number): { x: number; y: number; xd?: number; i: number } => {
    const i = clamp(Math.ceil(p - 1e-9) - 1, 0, N - 1);
    const r = clamp(p - i);
    const g = at(geo, i);
    const prev = i > 0 ? at(geo, i - 1) : undefined;
    const prevEnd = prev ? prev.end : follow ? 0 : g.start;
    const prevCv = prev ? prev.cv : g.cv;
    if (g.kind === 'hops') {
      const n = g.segs.length;
      const s = clamp(r * n, 0, n - 1e-9);
      const j = Math.floor(s);
      const m = bez(at(g.segs, j), ease(s - j));
      return { x: m[0], y: m[1], i };
    }
    const tgt = g.end;
    if (prevCv === g.cv) {
      const x = lerp(prevEnd, tgt, ease(r));
      const q = g.cv.at(x);
      return { x: q.x, y: q.y, xd: x, i };
    }
    const from = prevCv.at(prevEnd);
    const to = g.cv.at(tgt);
    const t = ease(r);
    return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), xd: lerp(prevEnd, tgt, t), i };
  };
  const litOf =
    (id: string) =>
    (state: number): number =>
      at(tl.info, state).lit.has(id) ? 1 : 0;
  const sequential = (state: number): number => (at(tl.info, state).upTo !== undefined ? 1 : 0);
  const setLine = (ln: PlotLine, shown: number, focus: number): void => {
    ln.ink.setAttribute('opacity', shown.toFixed(3));
    ln.ghost.setAttribute('opacity', (1 - shown).toFixed(3));
    ln.ink.setAttribute('stroke', focus > 0.5 ? pal.accLine : pal.ink2);
    ln.ink.setAttribute('stroke-width', focus > 0.5 ? '2.6' : '1.8');
  };
  const lineShown = (ln: PlotLine, reach: readonly number[]): number => {
    const idx = ln.spec.with === undefined ? -1 : ids.indexOf(ln.spec.with);
    return idx < 0 ? 1 : ease(at(reach, idx));
  };
  return {
    height: H,
    caption:
      [note.caption ?? pic.caption ?? '', ...cutLines.map((t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`)]
        .filter(Boolean)
        .join(' ') || undefined,
    update(w: Tween) {
      const p = tl.reachedAt(w, N);
      const bl = N > 0 ? ballAt(p) : { x: 0, y: 0, i: 0 };
      const reach = items.map((_, i) => clamp(p - i));
      // curves
      for (const cv of curves) {
        const focus = tl.blend(w, litOf(cv.id));
        if (!follow) {
          cv.part.set(1, focus);
          continue;
        }
        let xr = 0;
        let any = false;
        geo.forEach((g, i) => {
          if (g.cv !== cv || at(reach, i) <= 0) return;
          any = true;
          const prevEnd = geo.slice(0, i).reduce((m, q) => (q.cv === cv ? Math.max(m, q.end) : m), 0);
          xr = Math.max(xr, lerp(prevEnd, g.end, ease(at(reach, i))));
        });
        cv.part.set(any ? cv.at(xr).f : 0, focus);
      }
      for (const c of curveLabs) {
        const on = c.cv.part.level() > 0 || !follow;
        const focus = tl.blend(w, litOf(c.spec.id));
        c.lab.tone(focus > 0.5 ? 'acc' : on ? (toneOf(c.spec.tone) ?? 'ink2') : 'faint');
      }
      // items
      geo.forEach((g, i) => {
        const lev = at(reach, i);
        const f = tl.blend(w, focusFn(tl.info, ids, i));
        if (g.kind === 'at') g.part.set(ease(lev), f);
        else if (g.kind === 'span') {
          let L = lev;
          const sameItem = bl.i === i && bl.xd !== undefined;
          if (lev > 0 && lev < 1 && sameItem) L = clamp(((bl.xd ?? 0) - g.start) / (g.end - g.start || 1));
          g.part.set(lev <= 0 ? 0 : lev >= 1 ? 1 : L, f);
        } else {
          const n = g.segs.length;
          const pr = lev * n; // hops passed
          const k0 = Math.floor(Math.min(pr, n));
          const fr = Math.min(pr, n) - k0;
          let done = 0;
          g.segs.forEach((s, j) => {
            done += j < k0 ? s.len : j === k0 ? s.len * ease(fr) : 0;
          });
          g.part.set(lev <= 0 ? 0 : done / g.totalLen, f);
          g.dots.forEach((dt, j) => {
            const on = pr >= j - 1e-6 && lev > 0 ? 1 : 0;
            dt.setAttribute('opacity', String(on));
            dt.setAttribute('fill', f > 0.5 && on ? pal.acc : pal.ink);
            dt.setAttribute('stroke', f > 0.5 && on && pal.accent === 'marker' ? pal.ink : pal.paper);
          });
        }
        leaders[i]?.setAttribute('opacity', (0.35 + 0.65 * ease(lev)).toFixed(2));
        at(labs, i).tone(f > 0.5 && lev > 0.3 ? 'acc' : lev > 0.5 ? 'ink' : 'faint');
        at(swipes, i).set(f * (lev > 0 ? 1 : 0) * clamp((lev - 0.3) / 0.5));
      });
      // reference lines
      for (const ln of lines) {
        const shown = lineShown(ln, reach);
        const focus = tl.blend(w, litOf(ln.id)) * (shown > 0.5 ? 1 : 0);
        setLine(ln, shown, focus);
        ln.lab?.tone(focus > 0.5 ? 'acc' : shown > 0.5 ? 'ink2' : 'faint');
      }
      // the ball marks the place the reader has come to: not while the whole picture is shown
      const going = tl.blend(w, sequential);
      ball.setAttribute('cx', f1(bl.x).toFixed(1));
      ball.setAttribute('cy', f1(bl.y).toFixed(1));
      ball.setAttribute('opacity', (clamp(p * 5) * going).toFixed(2));
      ball.setAttribute('fill', pal.acc);
    },
    pulse(id) {
      const ln = lines.find((q) => q.id === id);
      if (ln) {
        setLine(ln, 1, 1);
        ln.lab?.tone('acc');
        return;
      }
      const cl = curveLabs.find((q) => q.spec.id === id);
      if (cl) cl.lab.tone('acc');
      k.emphasise(id);
    },
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
