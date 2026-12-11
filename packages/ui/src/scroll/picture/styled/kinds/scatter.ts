import { at, clamp, ease, f1, lerp } from '../util';
import { catmull, startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, Point, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { focusFn, toneOf, type PictureOf } from './common';
import { sketchNote } from './layout';
import { cloudOf, coarse, fitPolynomial, type Cloud } from './plot';
import { makePlacer, type Anchor, type Pick } from './placer';

type ScatterPicture = PictureOf<'scatter'>;

interface GroupGeo {
  readonly id: string;
  readonly spec: ScatterPicture['groups'][number];
  readonly cloud: Cloud;
  /** The points and ring on the plate. */
  readonly px: readonly Point[];
  readonly ring: readonly Point[];
  /** The part that draws the dots: named by the item that picks the cloud out, else by the group. */
  readonly part: Part;
  readonly outline: SVGPathElement | null;
}

interface ItemGeo {
  readonly kind: 'group' | 'fit' | 'path';
  readonly part: Part;
  readonly anchors: Anchor[];
  readonly group?: GroupGeo;
  readonly pts: readonly Point[];
  readonly lens: readonly number[];
  readonly total: number;
  readonly dots: readonly SVGCircleElement[];
}

/**
 * Scatter: where things sit in a two-way space. Clouds of seeded points (the same on every draw), a dashed outline around a
 * cloud that is picked out, a line over a cloud that fits it (straight, smooth, or through every point) and one point that
 * moves along a path. The axes are two hand-inked arrows with their words; labels are placed where they hit nothing, with a
 * pencil leader when far from what they name. Always a sketch: the plate says so. (Round 5's `MIXKINDS.scatter`, round 6's
 * lettering; clouds come from the product's words and whole steps, see `plot.ts`.)
 */
export function drawScatter(svg: SVGSVGElement, pic: ScatterPicture, states: StateList, env: DrawEnv): StyledDrawing {
  const items = pic.items;
  const N = items.length;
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
  const PX0 = 30;
  const PX1 = 346;
  const PY0 = 38;
  const PY1 = H - 50;
  const mx = (x: number): number => PX0 + 12 + x * (PX1 - PX0 - 26);
  const my = (y: number): number => PY1 - 12 - y * (PY1 - PY0 - 26);
  const toPlate = ([x, y]: Point): Point => [mx(x), my(y)];
  const pl = makePlacer(k, H, 1.2);

  // ---- axes
  const pn = k.penFor('axes');
  for (const a of [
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
  ]) {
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
  const axisText = (a: ScatterPicture['x']): string =>
    a.low !== undefined && a.high !== undefined ? `${a.label}, ${a.low} to ${a.high}` : a.label;
  const ylab = k.text('labels', axisText(pic.y), {
    x: 8,
    y: 22 + (k.ts - 1) * 15,
    size: 16,
    anchor: 'start',
    tone: 'ink2',
    maxW: 340,
    lines: 1,
  });
  const xlab = k.text('labels', axisText(pic.x), {
    x: PX1,
    y: PY1 + 22,
    size: 16,
    anchor: 'end',
    tone: 'ink2',
    maxW: 330,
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

  // ---- the clouds: the groups that are not items are drawn from the start; group items ink in as they are reached
  const itemOfGroup = new Map<string, string>();
  for (const it of items) if (it.group !== undefined) itemOfGroup.set(it.group, it.id);
  const groups: GroupGeo[] = pic.groups.map((spec) => {
    const cloud = cloudOf(pic.id, spec);
    const px = cloud.points.map(toPlate);
    const ring = cloud.ring.map(toPlate);
    const picked = itemOfGroup.get(spec.id);
    const hollow = spec.marker === 'hollow';
    const pg = k.penFor(`d${spec.id}`);
    const d = px.map(([x, y]) => pg.circle(x, y, hollow ? 3.9 : 3.7, 0.4)).join('');
    const part = k.part(picked ?? spec.id, {
      kind: 'fill',
      d,
      width: hollow ? 1.9 : 1.6,
      ...(hollow ? { fill: 'none', accFill: 'none' } : {}),
      level: picked === undefined ? 1 : 0,
    });
    for (const [x, y] of px) pl.blockPt(x, y, 7.5);
    let outline: SVGPathElement | null = null;
    if (picked !== undefined && !hollow) {
      outline = k.el(
        'path',
        {
          d: catmull(ring, true),
          fill: 'none',
          stroke: pal.ink2,
          'stroke-width': 1.8,
          'stroke-dasharray': '6 5',
          'stroke-linecap': 'round',
          opacity: 0,
        },
        part.g,
      );
      pl.blockPoly([...ring, at(ring, 0)], 3, 6);
    }
    return { id: spec.id, spec, cloud, px, ring, part, outline };
  });
  const groupById = (id: string): GroupGeo => groups.find((q) => q.id === id) ?? at(groups, 0);
  const ringAnchors = (g: GroupGeo): Anchor[] =>
    [0, 3, 6, 9, 12, 15, 18, 21].map((j) => ({ x: at(g.ring, j)[0], y: at(g.ring, j)[1], pad: 7 }));

  // ---- items
  const geo: ItemGeo[] = items.map((it): ItemGeo => {
    if (it.fit !== undefined) {
      const G = groupById(it.fit.group);
      const sorted = [...G.cloud.points].sort((a, b) => a[0] - b[0]);
      const n = sorted.length;
      let dense: Point[];
      let line: string;
      if (it.fit.form === 'through') {
        dense = Array.from({ length: 61 }, (_, q): Point => {
          const t = (q / 60) * (n - 1);
          const j = Math.min(n - 2, Math.floor(t));
          const f = t - j;
          const p0 = at(sorted, Math.max(0, j - 1));
          const p1 = at(sorted, j);
          const p2 = at(sorted, j + 1);
          const p3 = at(sorted, Math.min(n - 1, j + 2));
          const cr = (a: number, b: number, c: number, d2: number): number =>
            0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d2) * f * f + (-a + 3 * b - 3 * c + d2) * f * f * f);
          return toPlate([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
        });
        line = catmull(sorted.map(toPlate), false);
      } else {
        const co = fitPolynomial(G.cloud.points, it.fit.form === 'smooth' ? 2 : 1);
        const a0 = Math.max(0.03, at(sorted, 0)[0] - 0.06);
        const a1 = Math.min(0.97, at(sorted, n - 1)[0] + 0.06);
        dense = Array.from({ length: 41 }, (_, q): Point => {
          const x = lerp(a0, a1, q / 40);
          const y = co.reduce((sum, c, i2) => sum + c * x ** i2, 0);
          return toPlate([x, clamp(y, 0.02, 0.98)]);
        });
        line = catmull(dense, false);
      }
      const part = k.part(it.id, { kind: 'line', d: line, width: 3.2, tone: toneOf(it.tone) });
      pl.blockPoly(dense, 5.5);
      const anchors = [0.5, 0.2, 0.8, 0.05, 0.95, 0.35, 0.65].map((f): Anchor => {
        const q = at(dense, Math.round(f * (dense.length - 1)));
        return { x: q[0], y: q[1], pad: 7 };
      });
      return { kind: 'fit', part, group: G, anchors, pts: [], lens: [], total: 0, dots: [] };
    }
    if (it.path !== undefined) {
      const pts = it.path.map((p): Point => [mx(coarse(p.x)), my(coarse(p.y))]);
      const lens = [0];
      for (let j = 1; j < pts.length; j += 1) {
        const a = at(pts, j - 1);
        const b = at(pts, j);
        lens.push(at(lens, j - 1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const total = at(lens, lens.length - 1);
      const first = at(pts, 0);
      const part =
        pts.length > 1
          ? k.part(it.id, { kind: 'line', d: catmull(pts, false), width: 2.6, tone: toneOf(it.tone) })
          : k.part(it.id, {
              kind: 'fill',
              d: k.penFor(it.id).circle(first[0], first[1], 9, 0.5),
              width: 2.2,
              tone: toneOf(it.tone),
            });
      if (pts.length > 1) pl.blockPoly(pts, 8);
      else pl.blockPt(first[0], first[1], 14);
      const dots =
        pts.length > 1
          ? pts.map(([x, y]) =>
              k.el(
                'circle',
                { cx: f1(x), cy: f1(y), r: 3.6, fill: pal.ink, stroke: pal.paper, 'stroke-width': 1.2, opacity: 0 },
                part.g,
              ),
            )
          : [];
      const anchors: Anchor[] =
        pts.length > 1
          ? [
              ...pts.map(([x, y]): Anchor => ({ x, y, pad: 9 })),
              ...pts
                .slice(1)
                .map((q, j): Anchor => ({ x: (q[0] + at(pts, j)[0]) / 2, y: (q[1] + at(pts, j)[1]) / 2, pad: 8 })),
            ]
          : [{ x: first[0], y: first[1], pad: 12 }];
      return { kind: 'path', part, anchors, pts, lens, total, dots };
    }
    const G = groupById(it.group ?? '');
    const anchors: Anchor[] =
      G.spec.marker === 'hollow' ? G.px.map(([x, y]): Anchor => ({ x, y, pad: 9 })) : ringAnchors(G);
    return { kind: 'group', part: G.part, group: G, anchors, pts: [], lens: [], total: 0, dots: [] };
  });
  const ball = k.el(
    'circle',
    { r: 7, fill: pal.acc, stroke: pal.ink, 'stroke-width': 2.2, opacity: 0 },
    k.layer('top'),
  );

  // ---- labels: the captions of the clouds that are not items, then the items (every state at once)
  const statics: { readonly G: GroupGeo; readonly lab: Label | null }[] = [];
  for (const G of groups) {
    if (itemOfGroup.has(G.id)) continue;
    if (G.spec.label === undefined) {
      statics.push({ G, lab: null });
      continue;
    }
    const pk = pl.place1(G.spec.label, ringAnchors(G), G.id, 15);
    pk.lab.tone('ink2');
    pl.commit(pk.lab, pk);
    pl.leader(`cap${G.id}`, pk, pk.lab);
    statics.push({ G, lab: pk.lab });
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
  const cutLines = picks.flatMap((p, i) => ((p.lab.el.textContent ?? '').includes('…') ? [at(items, i).label] : []));
  const leaders = picks.map((pk, i) => pl.leader(at(ids, i), pk, pk.lab));
  const swipes: Swipe[] = labs.map((l) => k.swipe(l.box()));

  // ---- per frame
  /** A group id lights the cloud, and the item that picks the cloud out. */
  const alias = (i: number): readonly string[] => {
    const g = at(geo, i);
    return g.kind === 'group' && g.group ? [at(ids, i), g.group.id] : [at(ids, i)];
  };
  const litOf =
    (id: string) =>
    (state: number): number =>
      at(tl.info, state).lit.has(id) ? 1 : 0;
  return {
    height: H,
    caption:
      [note.caption ?? pic.caption ?? '', ...cutLines.map((t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`)]
        .filter(Boolean)
        .join(' ') || undefined,
    update(w: Tween) {
      const p = tl.reachedAt(w, N);
      const reach = items.map((_, i) => clamp(p - i));
      let ballOn = 0;
      let bx = 0;
      let by = 0;
      geo.forEach((g, i) => {
        const lev = at(reach, i);
        const f = tl.blend(w, focusFn(tl.info, ids, i, alias));
        const e = ease(lev);
        if (g.kind === 'group') {
          g.part.set(e, f);
          g.group?.outline?.setAttribute('opacity', (e * 0.9).toFixed(2));
        } else if (g.kind === 'fit') g.part.set(e, f);
        else {
          g.part.set(e, f);
          if (lev > 0) {
            // the point travels along its path
            const L = g.total * e;
            let j = 0;
            while (j < g.lens.length - 2 && at(g.lens, j + 1) < L) j += 1;
            const t = g.total ? (L - at(g.lens, j)) / (at(g.lens, j + 1) - at(g.lens, j) || 1) : 0;
            const a0 = at(g.pts, j);
            const a1 = at(g.pts, Math.min(j + 1, g.pts.length - 1));
            ballOn = Math.max(ballOn, clamp(lev * 6));
            bx = lerp(a0[0], a1[0], clamp(t));
            by = lerp(a0[1], a1[1], clamp(t));
            g.dots.forEach((dt, q) => {
              dt.setAttribute('opacity', L >= at(g.lens, q) - 1e-6 ? '1' : '0');
              dt.setAttribute('fill', f > 0.5 ? pal.acc : pal.ink);
              dt.setAttribute('stroke', f > 0.5 && pal.accent === 'marker' ? pal.ink : pal.paper);
            });
          } else g.dots.forEach((dt) => dt.setAttribute('opacity', '0'));
        }
        leaders[i]?.setAttribute('opacity', (0.35 + 0.65 * e).toFixed(2));
        at(labs, i).tone(f > 0.5 && lev > 0.3 ? 'acc' : lev > 0.5 ? 'ink' : 'faint');
        at(swipes, i).set(f * (lev > 0 ? 1 : 0) * clamp((lev - 0.3) / 0.5));
      });
      // a cloud that is not an item is drawn from the start, and a state can light it by naming it
      for (const c of statics) {
        const focus = tl.blend(w, litOf(c.G.id));
        c.G.part.set(1, focus);
        c.lab?.tone(focus > 0.5 ? 'acc' : 'ink2');
      }
      ball.setAttribute('cx', bx.toFixed(1));
      ball.setAttribute('cy', by.toFixed(1));
      ball.setAttribute('opacity', ballOn.toFixed(2));
      ball.setAttribute('fill', pal.acc);
    },
    // a group's id names a cloud that the item picking it out draws (the item's part), else the cloud's own part
    pulse: (id) => k.emphasise(itemOfGroup.get(id) ?? id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
