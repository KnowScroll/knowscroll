import { at, clamp, ease, f1, lerp } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { Box, DrawEnv, Label, Part, Point, Side, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { fmt, focusFn, labTone, probeOf, toneOf, type PictureOf } from './common';
import { stopShort } from './layout';

type ChartPicture = PictureOf<'chart'>;

interface Grow {
  readonly part: Part;
  readonly scale: false | 'x' | 'y';
}

interface Mark {
  readonly i: number;
  readonly lab: Label;
  readonly arrow: Part | null;
  readonly inside: boolean;
}

const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * Chart: bars or a line of cited numbers, every label and (unless the data says values are hidden) every value written on
 * the drawing, a hand-inked baseline and the unit at the top. Few points: columns / a left-to-right line with the names
 * under them. Many points or long names: one row per point (names at the left, bars or a line running across, time
 * reading downwards), so no name is ever squeezed or cut. Bars grow from the baseline; a line draws on, point by point.
 * (Round 5's `MIXKINDS.chart`. The prototype printed every value whatever the data said; here `values: 'hidden'` is
 * honoured, which the drawer's code already allowed for.)
 */
export function drawChart(svg: SVGSVGElement, pic: ChartPicture, states: StateList, env: DrawEnv): StyledDrawing {
  const P = pic.points;
  const n = P.length;
  const isLine = pic.form === 'line';
  const hidden = pic.values === 'hidden';
  // The unit labels the numbers on the plate: with the values hidden there are none to label, so it is not written.
  const unit = hidden ? '' : (pic.unit ?? '');
  const shortU = !!unit && unit.length <= 2 && !hidden;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
    H: 360,
  });
  const ts = k.ts;
  const pal = k.pal;
  const tl = makeTimeline(states);
  const ids = P.map((p) => p.id);
  const vals = P.map((p) => Number(p.value.replace(/,/g, '')) || 0);
  const vmin = Math.min(...vals);
  const vmax = Math.max(...vals);
  let lo = Math.min(0, vmin);
  let hi = Math.max(0, vmax);
  let zoom = false;
  if (isLine && vmin > 0 && vmin > 0.6 * vmax) {
    const range = Math.max(vmax - vmin, vmax * 0.05);
    const step = Math.pow(10, Math.floor(Math.log10(range)));
    lo = Math.floor((vmin - range * 0.5) / step) * step;
    zoom = true;
  }
  if (hi === lo) hi = lo + 1;
  const hasNeg = lo < 0;
  const txt = P.map((p) => fmt(p.value) + (shortU ? unit : ''));
  const pr = probeOf(k);
  const PADv = 12;
  const slot = (360 - 2 * PADv) / n;
  const LV = n <= 5 ? 16 : 14;
  const lblV = P.map((p) => pr.wrapN(p.label, LV, slot - 4));
  const VS = n <= 6 ? 17 : 15;
  const vertical =
    lblV.every((r) => r.ok && r.rows.length <= 3) &&
    (hidden || Math.max(...txt.map((t) => pr.w(t, VS))) <= slot - 2) &&
    slot >= 26;
  const header =
    (unit && !shortU ? `in ${unit}` : '') +
    (zoom ? `${unit && !shortU ? ', ' : ''}scale starts at ${fmt(String(lo))}` : '');
  const grow: Grow[] = [];
  let valLabs: Label[] = [];
  let catLabs: Label[] = [];
  let linePart: Part | null = null;
  let areaClip: SVGRectElement | null = null;
  let H: number;
  const guides: SVGPathElement[] = [];
  const pts: Point[] = [];
  let y0 = 0;
  let x0b = 0;
  let cum: number[] = [];
  const barOpts = (p: (typeof P)[number]): { tone: 'warm' | 'cool' | undefined } => ({ tone: toneOf(p.tone) });
  const mkLine = (ptsXY: readonly Point[]): Part => {
    const rnd = k.penFor('line').rnd; // one continuous hand-drawn path (a dash offset restarts at every sub-path, so no M between points)
    const first = at(ptsXY, 0);
    let d = `M${f1(first[0])} ${f1(first[1])}`;
    for (let i = 1; i < ptsXY.length; i += 1) {
      const [ax, ay] = at(ptsXY, i - 1);
      const [bx, by] = at(ptsXY, i);
      const L = Math.hypot(bx - ax, by - ay) || 1;
      const bow = (rnd() - 0.5) * Math.min(3, L * 0.03 + 0.6);
      d += `Q${f1((ax + bx) / 2 - ((by - ay) / L) * bow)} ${f1((ay + by) / 2 + ((bx - ax) / L) * bow)} ${f1(bx)} ${f1(by)}`;
    }
    cum = [0];
    for (let i = 1; i < ptsXY.length; i += 1) {
      const a = at(ptsXY, i - 1);
      const b = at(ptsXY, i);
      cum.push(at(cum, i - 1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const tot = at(cum, cum.length - 1) || 1;
    cum = cum.map((c) => c / tot);
    return k.part('line', { kind: 'line', d, width: 3.6 });
  };
  const dotPart = (p: (typeof P)[number], x: number, y: number): Part =>
    k.part(p.id, { d: k.penFor(p.id).circle(x, y, 7, 0.6), tone: toneOf(p.tone) });

  if (vertical) {
    const labRows = Math.max(...lblV.map((r) => r.rows.length));
    const labH = labRows * LV * ts * 1.1 + 10;
    H = n <= 3 ? 300 : 320;
    const yBot = H - labH - 8;
    const yTop = 54;
    const yEnd0 = yBot - (hasNeg ? 34 : 0);
    const Y = (v: number): number => yTop + ((hi - v) / (hi - lo)) * (yEnd0 - yTop);
    y0 = Y(Math.max(lo, Math.min(0, hi)));
    const bw = Math.min(slot * 0.54, 44);
    P.forEach((_, i) => {
      pts.push([PADv + slot * (i + 0.5), Y(at(vals, i))]);
    });
    k.finish(H);
    if (isLine) {
      P.forEach((_, i) => {
        const [px, py] = at(pts, i);
        guides.push(
          k.el(
            'path',
            {
              d: `M${px} ${py + 7}L${px} ${y0}`,
              stroke: pal.pencil,
              'stroke-width': 1.4,
              'stroke-dasharray': '1 5',
              'stroke-linecap': 'round',
              fill: 'none',
            },
            k.layer('back'),
          ),
        );
      });
      const cid = k.id('area');
      const cp = k.el('clipPath', { id: cid }, k.defs);
      areaClip = k.el('rect', { x: 0, y: 0, width: 0, height: H }, cp);
      const first = at(pts, 0);
      const last = at(pts, n - 1);
      k.el(
        'path',
        {
          d: `M${first[0]} ${y0}${pts.map((q) => `L${q[0]} ${q[1]}`).join('')}L${last[0]} ${y0}Z`,
          fill: pal.well,
          'clip-path': `url(#${cid})`,
        },
        k.layer('back'),
      );
      linePart = mkLine(pts);
      P.forEach((p, i) => {
        const [px, py] = at(pts, i);
        grow.push({ part: dotPart(p, px, py), scale: false });
      });
    } else {
      P.forEach((p, i) => {
        const [cx, ye] = at(pts, i);
        const top = Math.min(y0, ye);
        const h = Math.max(3, Math.abs(ye - y0));
        const part = k.part(p.id, { d: k.penFor(p.id).rect(cx - bw / 2, top, bw, h, 4, 0.8), ...barOpts(p) });
        grow.push({ part, scale: 'y' });
      });
    }
    k.el(
      'path',
      {
        d: k.penFor('base').line(PADv - 4, y0, 360 - PADv + 4, y0),
        stroke: pal.ink,
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
        fill: 'none',
      },
      k.layer('lines'),
    );
    catLabs = P.map((p, i) => {
      const x = at(pts, i)[0];
      const l = k.text('labels', p.label, {
        x,
        y: 0,
        size: LV,
        maxW: slot - 4,
        lines: 3,
        min: LV,
        lh: 1.08,
        tone: 'faint',
      });
      l.move(x, yBot + 8 + l.ascent, 'middle');
      return l;
    });
    grow.forEach((g) => k.blockPart(g.part, 2));
    if (linePart) k.blockPart(linePart, 4);
    k.block({ x: 0, y: y0 - 2, width: 360, height: 4 });
    catLabs.forEach((l) => k.block(l.box()));
    if (!hidden) {
      valLabs = P.map((_, i) => k.text('labels', at(txt, i), { x: at(pts, i)[0], y: 0, size: VS, tone: 'faint' }));
      valLabs.forEach((l, i) => {
        const [px, py] = at(pts, i);
        const v = at(vals, i);
        if (isLine) {
          const b = { x: px - 6, y: py - 6, width: 12, height: 12 };
          const before = vals[i - 1] ?? v;
          const after = vals[i + 1] ?? v;
          const sides: Side[] = v < before && v <= after ? ['below', 'above'] : ['above', 'below', 'right', 'left'];
          k.place(l, b, sides, 5);
        } else {
          const up = v >= 0;
          l.move(px, up ? py - 8 : py + 6 + l.ascent, 'middle');
          k.block(l.box());
        }
      });
    }
  } else {
    // one row per point
    const hasHead = !!header;
    const topH = hasHead ? 34 : 16;
    const rhRaw = (360 - topH - 12) / n;
    const rh0 = Math.max(20, Math.min(62, rhRaw));
    H = Math.max(220, Math.min(360, topH + n * rh0 + 12));
    const rh = Math.max(20, Math.min(62, (H - topH - 12) / n));
    const sz = rh >= 40 ? 16 : rh >= 30 ? 15 : 14;
    const maxLines = rh >= sz * 1.1 * 2 + 6 ? 2 : 1;
    let Lw = 152;
    for (const w of [86, 100, 116, 134, 152]) {
      if (
        P.every((p) => {
          const r = pr.wrapN(p.label, sz, w);
          return r.ok && r.rows.length <= maxLines;
        })
      ) {
        Lw = w;
        break;
      }
    }
    const vw = hidden ? 6 : Math.max(...txt.map((t) => pr.w(t, sz))) + 8;
    const negW = hasNeg && !hidden ? Math.max(...vals.map((v, i) => (v < 0 ? pr.w(at(txt, i), sz) : 0))) + 8 : 0;
    const px0 = 8 + Lw + 10 + negW;
    const px1 = 360 - 8 - vw;
    const X = (v: number): number => px0 + ((v - lo) / (hi - lo)) * (px1 - px0);
    x0b = X(Math.max(lo, Math.min(0, hi)));
    const bt = Math.max(9, Math.min(28, rh * 0.74));
    P.forEach((_, i) => {
      pts.push([X(at(vals, i)), topH + (i + 0.5) * rh]);
    });
    k.finish(H);
    const baseTop = topH - 4;
    const baseBot = topH + n * rh + 2;
    if (isLine)
      P.forEach((_, i) => {
        const [px, py] = at(pts, i);
        guides.push(
          k.el(
            'path',
            {
              d: `M${px0 - 4} ${py}L${px - 8} ${py}`,
              stroke: pal.pencil,
              'stroke-width': 1.4,
              'stroke-dasharray': '1 5',
              'stroke-linecap': 'round',
              fill: 'none',
            },
            k.layer('back'),
          ),
        );
      });
    k.el(
      'path',
      {
        d: k.penFor('base').line(x0b, baseTop, x0b, baseBot),
        stroke: pal.ink,
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
        fill: 'none',
      },
      k.layer('lines'),
    );
    if (isLine) {
      linePart = mkLine(pts);
      P.forEach((p, i) => {
        const [px, py] = at(pts, i);
        grow.push({ part: dotPart(p, px, py), scale: false });
      });
    } else {
      P.forEach((p, i) => {
        const [xe, cy] = at(pts, i);
        const left = Math.min(x0b, xe);
        const w = Math.max(3, Math.abs(xe - x0b));
        const part = k.part(p.id, { d: k.penFor(p.id).rect(left, cy - bt / 2, w, bt, 4, 0.8), ...barOpts(p) });
        grow.push({ part, scale: 'x' });
      });
    }
    catLabs = P.map((p, i) => {
      const l = k.text('labels', p.label, {
        x: 8 + Lw,
        y: 0,
        anchor: 'end',
        size: sz,
        maxW: Lw,
        lines: maxLines,
        min: sz,
        lh: 1.05,
        tone: 'faint',
      });
      l.move(8 + Lw, at(pts, i)[1] - l.height / 2 + l.ascent, 'end');
      return l;
    });
    grow.forEach((g) => k.blockPart(g.part, 2));
    if (linePart) k.blockPart(linePart, 4);
    catLabs.forEach((l) => k.block(l.box()));
    k.block({ x: x0b - 2, y: baseTop, width: 4, height: baseBot - baseTop });
    if (!hidden) {
      valLabs = P.map((_, i) => k.text('labels', at(txt, i), { x: 0, y: 0, size: sz, tone: 'faint' }));
      valLabs.forEach((l, i) => {
        const [xe, cy] = at(pts, i);
        if (isLine) {
          k.place(l, { x: xe - 6, y: cy - 6, width: 12, height: 12 }, ['right', 'left'], 5);
        } else if (at(vals, i) >= 0) {
          l.move(xe + 6, cy - l.height / 2 + l.ascent + 1, 'start');
          k.block(l.box());
        } else {
          l.move(xe - 6, cy - l.height / 2 + l.ascent + 1, 'end');
          k.block(l.box());
        }
      });
    }
  }
  if (header) {
    const hl = k.text('labels', header, { x: 8, y: 20, anchor: 'start', size: 14.5, tone: 'ink2', halo: false });
    k.block(hl.box());
  }
  // marks: labels written on the drawing, with a small arrow to the point they name
  const rowRects = (): Box[] => [
    ...valLabs.map((l) => l.box()),
    ...catLabs.map((l) => l.box()),
    ...grow.map((g) => {
      const b = g.part.ink.getBBox();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    }),
    ...(header ? [{ x: 0, y: 0, width: 360, height: 28 }] : []),
    { x: x0b - 3, y: 0, width: 6, height: 360 },
  ];
  const markBoxes: Box[] = [];
  const marks: Mark[] = [];
  (pic.marks ?? []).forEach((m, mi) => {
    const i = ids.indexOf(m.point);
    if (i < 0) return;
    const lab = k.text('labels', m.label, {
      x: 0,
      y: 0,
      size: 15,
      maxW: 120,
      lines: 2,
      min: 14,
      lh: 1.08,
      tone: 'faint',
    });
    const [px, py] = at(pts, i);
    const v = at(vals, i);
    let arrow: Part | null = null;
    if (vertical || isLine) {
      const sides: Side[] = vertical
        ? v >= 0
          ? ['above', 'right', 'left']
          : ['below', 'right', 'left']
        : ['right', 'left', 'above', 'below'];
      const tgt = vertical
        ? { x: px - 12, y: py - (v >= 0 ? 28 : 0), width: 24, height: 28 }
        : { x: px - 6, y: py - 8, width: 12 + (hidden ? 0 : 48), height: 16 };
      k.place(lab, tgt, sides, 8);
      const b = lab.box();
      const cxm = clamp(px, b.x, b.x + b.width);
      const cym = clamp(py, b.y, b.y + b.height);
      const dist = Math.hypot(px - cxm, py - cym);
      if (dist > 22) {
        const ux = (px - cxm) / dist;
        const uy = (py - cym) / dist;
        const from: Point = [cxm + ux * 4, cym + uy * 4];
        // a number or a name written on the plate may stand between the label and the point (a narrow lettering lets the
        // label sit right above the number): the arrow then stops short of it, and is left out when too little is left
        const end = stopShort(
          from,
          [px - ux * 12, py - uy * 12],
          [...valLabs.map((l) => l.box()), ...catLabs.map((l) => l.box())],
        );
        if (Math.hypot(end[0] - from[0], end[1] - from[1]) >= 8) {
          const a = k.penFor(`mk${mi}`).arrow([from, end], { head: 7 });
          arrow = k.part(`mk${mi}`, { kind: 'line', d: a.shaft, head: a.head, width: 2.4 });
        }
      }
      marks.push({ i, lab, arrow, inside: false });
      return;
    }
    // bars in rows: write the mark inside its own bar when it fits, else in free air beside the values nearby
    const rects = [...rowRects(), ...markBoxes];
    const w = lab.box().width;
    const h = lab.height;
    let put: { j: number; r: Box } | null = null;
    let inside = false;
    const barLen = Math.abs(px - x0b);
    const bt2 = at(grow, i).part.ink.getBBox().height;
    if (barLen >= w + 18 && bt2 >= h + 1) {
      inside = true;
      const positive = v >= 0;
      lab.move(
        positive ? Math.min(x0b, px) + 9 : Math.max(x0b, px) - 9,
        py - h / 2 + lab.ascent + 1,
        positive ? 'start' : 'end',
      );
      lab.el.setAttribute('data-own', at(ids, i));
      put = { j: i, r: { x: 0, y: 0, width: 0, height: 0 } };
    }
    for (const j of inside ? [] : [i, i - 1, i + 1].filter((q) => q >= 0 && q < n)) {
      const vb = hidden ? { x: at(pts, j)[0] + 6, width: 0 } : at(valLabs, j).box();
      const x = at(vals, j) < 0 ? x0b + 12 : (hidden ? at(pts, j)[0] : vb.x + vb.width) + 10;
      const y = at(pts, j)[1] - h / 2 + lab.ascent;
      lab.move(x, y, 'start');
      const b = lab.box();
      const r = { x: b.x - 3, y: b.y - 1, width: b.width + 6, height: b.height + 2 };
      if (r.x + r.width <= 358 && r.y >= 2 && r.y + r.height <= 358 && rects.every((q) => overlapArea(r, q) < 1)) {
        put = { j, r };
        break;
      }
    }
    if (!put) {
      k.place(lab, { x: px - 6, y: py - 8, width: 12, height: 16 }, ['right', 'left', 'above', 'below'], 8);
      put = { j: i, r: lab.box() };
    }
    markBoxes.push(put.r);
    if (put.j !== i) {
      const b = lab.box();
      const sx = b.x + 10;
      const sy = put.j < i ? b.y + b.height + 2 : b.y - 2;
      const ey = py + (put.j < i ? -1 : 1) * (bt2 / 2 + 2);
      if (Math.abs(ey - sy) > 9) {
        const a = k.penFor(`mk${mi}`).arrow(
          [
            [sx, sy],
            [sx, ey],
          ],
          { head: 7 },
        );
        arrow = k.part(`mk${mi}`, { kind: 'line', d: a.shaft, head: a.head, width: 2.4 });
      }
    }
    marks.push({ i, lab, arrow, inside });
  });
  const swipeBox = (i: number): Box => (hidden ? at(catLabs, i).box() : at(valLabs, i).box());
  const swipes: Swipe[] = P.map((_, i) => k.swipe(swipeBox(i)));
  const tx = (g: Grow, lv: number): void => {
    const sc = ease(clamp(lv));
    let t: string | null = null;
    if (g.scale === 'y') t = `translate(0 ${f1(y0)}) scale(1 ${sc.toFixed(3)}) translate(0 ${-f1(y0)})`;
    else if (g.scale === 'x') t = `translate(${f1(x0b)} 0) scale(${sc.toFixed(3)} 1) translate(${-f1(x0b)} 0)`;
    if (t) {
      g.part.ink.setAttribute('transform', t);
      g.part.acc.setAttribute('transform', t);
    }
  };
  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const Rr = tl.reachedAt(w, n);
      P.forEach((p, i) => {
        const lv = ease(clamp(Rr - i));
        const fo = tl.blend(w, focusFn(tl.info, ids, i)) * (lv > 0 ? 1 : 0);
        const g = at(grow, i);
        g.part.set(g.scale ? Math.min(1, lv * 3) : lv, fo);
        tx(g, lv);
        at(catLabs, i).tone(
          labTone(lv, hidden ? fo : 0, hidden ? toneOf(p.tone) : undefined) === 'acc'
            ? 'acc'
            : lv < 0.5
              ? 'faint'
              : 'ink',
        );
        if (!hidden) at(valLabs, i).tone(fo > 0.5 ? 'acc' : lv < 0.5 ? 'faint' : 'ink');
        at(swipes, i).set(fo * lv);
      });
      if (linePart) {
        let lvl = 0;
        if (Rr > 1) {
          const idx = Math.min(n - 1, Rr - 1);
          const a = Math.floor(idx);
          const b = Math.min(n - 1, a + 1);
          lvl = lerp(at(cum, a), at(cum, b), idx - a);
        }
        linePart.set(lvl, 0);
        if (areaClip) {
          const idx = Math.max(0, Math.min(n - 1, Rr - 1));
          const a = Math.floor(idx);
          const b = Math.min(n - 1, a + 1);
          areaClip.setAttribute('width', Rr <= 1 ? '0' : (lerp(at(pts, a)[0], at(pts, b)[0], idx - a) + 2).toFixed(1));
        }
      }
      marks.forEach((m) => {
        const lv = ease(clamp(Rr - m.i));
        const fo = tl.blend(w, focusFn(tl.info, ids, m.i)) * (lv > 0 ? 1 : 0);
        m.lab.tone(
          m.inside
            ? fo > 0.5 && lv > 0.3
              ? 'onAcc'
              : lv > 0.5
                ? toneOf(at(P, m.i).tone)
                  ? 'ink'
                  : 'onInk'
                : 'faint'
            : lv > 0.5
              ? 'acc'
              : 'faint',
        );
        m.arrow?.set(lv, 0);
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
