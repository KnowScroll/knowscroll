import { at, clamp, ease, lerp, ramp } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, Point, Side, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { accTint, currentOf, focusFn, labTone, numBlob, toneOf, type NumBlob, type PictureOf } from './common';

/**
 * Cycle: a ring of numbered blobs joined by thick ring segments that ink in one by one; the last segment closes the ring.
 * The centre thing (if any) sits in the middle; with none, the middle counts the step. Labels sit outside the ring.
 * (Round 5's `MIXKINDS.cycle`; the prototype's idle dot that ran round the ring is left out.)
 */
export function drawCycle(svg: SVGSVGElement, pic: PictureOf<'cycle'>, states: StateList, env: DrawEnv): StyledDrawing {
  const items = pic.items;
  const n = items.length;
  const centre = pic.centre;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const tl = makeTimeline(states);
  // the ring grows when the centre words are wide in this lettering (the longest word must fit the well at 14 px or more)
  const needW = centre ? Math.max(...centre.label.split(/\s+/).map((word) => k.measure(word, 14))) + 10 : 0;
  const Rx = Math.max(n <= 4 ? 72 : n <= 6 ? 64 : 60, Math.min(80, needW / 1.72 + 22));
  const Ry = Rx * 1.32;
  const H0 = Math.min(350, Math.max(300, Ry * 2 + 140));
  k.finish(H0); // the label placer needs the real plate height
  const pal = k.pal;
  const ids = items.map((s) => s.id);
  const cx = 180;
  const cy = H0 / 2;
  const NR = 13 * Math.sqrt(k.ts);
  const g = (Math.PI * 2) / n;
  const ang = (i: number): number => -Math.PI / 2 + i * g;
  const at2 = (a: number): Point => [cx + Math.cos(a) * Rx, cy + Math.sin(a) * Ry];
  const rd = Rx - NR - 9;
  // middle: a pale well, the centre thing or the step counter
  const wellPen = k.penFor('well');
  const well = k.el(
    'path',
    { d: wellPen.ellipse(cx, cy, rd, rd * 1.25, 0.6), fill: pal.well, stroke: pal.rule, 'stroke-width': 1.5 },
    k.layer('back'),
  );
  let cLab: Label | null = null;
  let nLab: Label | null = null;
  let oLab: Label | null = null;
  if (centre) {
    cLab = k.text('labels', centre.label, {
      x: cx,
      y: cy,
      size: 16,
      maxW: rd * 1.72,
      lines: 3,
      min: 14,
      lh: 1.08,
      halo: false,
      tone: 'ink',
    });
    cLab.move(cx, cy - cLab.height / 2 + cLab.ascent, 'middle');
    well.setAttribute('data-part', centre.id);
  } else {
    nLab = k.text('labels', '1', { x: cx, y: cy - 1, size: 34, font: 'serif', weight: 700, halo: false, tone: 'ink' });
    oLab = k.text('labels', `of ${n}`, { x: cx, y: cy + 30, size: 14, halo: false, tone: 'ink2' });
  }
  const arcs: Part[] = [];
  const blobs: NumBlob[] = [];
  const labs: Label[] = [];
  for (let j = 0; j < n; j += 1) {
    const pad = (NR + 5) / ((Rx + Ry) / 2);
    const a0 = ang(j) + pad;
    const a1 = ang(j + 1) - pad;
    const m = 6;
    const pts: Point[] = [];
    for (let q = 0; q <= m; q += 1) pts.push(at2(lerp(a0, a1, q / m)));
    const a = k.penFor(`arc${j}`).arrow(pts, { head: 10 });
    arcs.push(k.part(`arc${j}`, { kind: 'line', d: a.shaft, head: a.head, width: 5.5 }));
  }
  items.forEach((it, i) => {
    const [x, y] = at2(ang(i));
    blobs.push(numBlob(k, it.id, x, y, NR, i + 1, toneOf(it.tone)));
  });
  arcs.forEach((a) => k.blockPart(a, 3));
  blobs.forEach((b) => k.blockPart(b.part, 3));
  k.block({ x: cx - rd, y: cy - rd * 1.25, width: rd * 2, height: rd * 2.5 });
  items.forEach((it, i) => {
    const [x, y] = at2(ang(i));
    const dx = Math.cos(ang(i));
    const dy = Math.sin(ang(i));
    const vertical: Side = dy < 0 ? 'above' : 'below';
    const sides: Side[] =
      Math.abs(dx) < 0.35
        ? [vertical, 'right', 'left']
        : dx > 0
          ? ['right', vertical, 'below']
          : ['left', vertical, 'below'];
    const first = at(sides, 0);
    const mw =
      first === 'right'
        ? Math.min(150, 354 - (x + NR + 8))
        : first === 'left'
          ? Math.min(150, x - NR - 8 - 6)
          : Math.min(200, 2 * Math.min(x - 6, 354 - x));
    const lab = k.text('labels', it.label, {
      x,
      y,
      anchor: 'start',
      size: 16,
      maxW: mw,
      lines: 3,
      min: 14,
      lh: 1.08,
      tone: 'faint',
    });
    k.place(lab, { x: x - NR, y: y - NR, width: NR * 2, height: NR * 2 }, sides, 7);
    labs.push(lab);
  });
  const swipes: Swipe[] = labs.map((l) => k.swipe(l.box()));
  k.finish(H0);
  return {
    height: H0,
    caption: pic.caption,
    update(w: Tween) {
      const Rr = tl.reachedAt(w, n);
      for (let i = 0; i < n; i += 1) {
        const lv = ease(clamp(Rr - i));
        const fo = tl.blend(w, focusFn(tl.info, ids, i)) * (lv > 0 ? 1 : 0);
        at(blobs, i).set(i === 0 ? lv : ramp(lv, 0.35, 1), fo);
        at(labs, i).tone(labTone(lv, fo, toneOf(at(items, i).tone)));
        at(swipes, i).set(fo * lv);
        const j = i - 1;
        if (j >= 0) at(arcs, j).set(ramp(lv, 0, 0.55), fo);
        if (i === n - 1) at(arcs, n - 1).set(ramp(lv, 0.55, 1), fo);
      }
      if (centre && cLab) {
        const cf = tl.blend(w, (b) => (at(tl.info, b).lit.has(centre.id) ? 1 : 0));
        well.setAttribute('fill', cf > 0.5 ? accTint(pal) : pal.well);
        cLab.tone(cf > 0.5 ? 'acc' : 'ink');
      } else if (nLab && oLab) {
        const cur = currentOf(tl, w, ids, Rr);
        nLab.el.textContent = String(cur >= 0 ? cur + 1 : n);
        oLab.el.textContent = cur >= 0 ? `of ${n}` : 'stops';
      }
    },
    pulse: (id) => {
      k.emphasise(id);
      if (centre && cLab && id === centre.id) {
        well.setAttribute('fill', accTint(pal));
        cLab.tone('acc');
      }
    },
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
