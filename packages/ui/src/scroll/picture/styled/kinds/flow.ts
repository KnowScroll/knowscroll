import { at, clamp, ease, ramp, sum } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, StyledDrawing, StateList, Swipe, Tween, Part } from '../types';
import { clearBelow, focusFn, labTone, numBlob, toneOf, type NumBlob, type PictureOf } from './common';

/**
 * Flow: steps down a hand-inked track: a numbered blob per step, an arrow that draws on to the next, the label and the
 * note written beside it. Notes are dropped (they stay in the text version) only when they would not fit. (Round 5's
 * `MIXKINDS.flow`; the prototype's idle dots that ran along the arrows are left out.)
 */
export function drawFlow(svg: SVGSVGElement, pic: PictureOf<'flow'>, states: StateList, env: DrawEnv): StyledDrawing {
  const steps = pic.steps;
  const n = steps.length;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const tl = makeTimeline(states);
  const ids = steps.map((s) => s.id);
  const few = n <= 3;
  const BR = (few ? 17 : 14) * Math.sqrt(k.ts);
  const CX = BR + 16;
  const LX = CX + BR + 14;
  const MAXW = 360 - LX - 12;
  const LS = few ? 20 : 17;
  const NS = few ? 16 : 14.5;
  const labs = steps.map((s) =>
    k.text('labels', s.label, {
      x: LX,
      y: 0,
      anchor: 'start',
      size: LS,
      maxW: MAXW,
      lines: 2,
      min: 15,
      lh: 1.1,
      tone: 'faint',
    }),
  );
  let notes = steps.map((s) =>
    s.note
      ? k.text('labels', s.note, {
          x: LX,
          y: 0,
          anchor: 'start',
          size: NS,
          maxW: MAXW,
          lines: 2,
          min: 14,
          lh: 1.12,
          tone: 'faint',
        })
      : null,
  );
  const content = (i: number, withNote: boolean): number => {
    const note = at(notes, i);
    return at(labs, i).height + (withNote && note ? 8 + note.height : 0);
  };
  const rowsH = (withNote: boolean): number[] =>
    steps.map((_, i) => Math.max(few ? 64 : 52, content(i, withNote) + 18));
  let rh = rowsH(true);
  if (sum(rh) + 20 > 352 && notes.some(Boolean)) {
    notes.forEach((x) => x?.el.remove());
    notes = notes.map(() => null);
    rh = rowsH(false);
  }
  const H0 = Math.max(220, Math.min(360, sum(rh) + 20));
  const extra = Math.max(0, H0 - 20 - sum(rh));
  rh = rh.map((h) => h + Math.min(extra / n, 44));
  const total = sum(rh);
  const H = k.finish(Math.max(H0, Math.min(360, total + 20)));
  let y = (H - total) / 2;
  const cys: number[] = [];
  const blobs: NumBlob[] = [];
  const swipes: Swipe[] = [];
  const arrows: Part[] = [];
  steps.forEach((_, i) => {
    const note = at(notes, i);
    const lab = at(labs, i);
    const c = content(i, !!note);
    const top = y + (at(rh, i) - c) / 2;
    lab.move(LX, top + lab.ascent);
    if (note) {
      note.move(LX, top + lab.height + 8 + note.ascent);
      clearBelow(lab, note);
    }
    cys.push(top + lab.size * 0.58);
    y += at(rh, i);
  });
  steps.forEach((s, i) => {
    blobs.push(numBlob(k, s.id, CX, at(cys, i), BR, i + 1, toneOf(s.tone)));
    swipes.push(k.swipe(at(labs, i).box()));
  });
  for (let i = 1; i < n; i += 1) {
    const y1 = at(cys, i - 1) + BR + 3;
    const y2 = at(cys, i) - BR - 5;
    const pen = k.penFor(`ar${i}`);
    const len = y2 - y1;
    const pts: [number, number][] =
      len > 30
        ? [
            [CX, y1],
            [CX + (i % 2 ? 2.5 : -2.5), (y1 + y2) / 2],
            [CX, y2],
          ]
        : [
            [CX, y1],
            [CX, y2],
          ];
    const a = pen.arrow(pts, { head: 8 });
    arrows.push(k.part(`ar${i}`, { kind: 'line', d: a.shaft, head: a.head, width: 3.2 }));
  }
  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const R = tl.reachedAt(w, n);
      for (let i = 0; i < n; i += 1) {
        const lv = ease(clamp(R - i));
        const fo = tl.blend(w, focusFn(tl.info, ids, i)) * (lv > 0 ? 1 : 0);
        at(blobs, i).set(i === 0 ? lv : ramp(lv, 0.35, 1), fo);
        const lab = at(labs, i);
        lab.tone(labTone(lv, fo, toneOf(at(steps, i).tone)));
        at(notes, i)?.tone(lv > 0.5 ? 'ink2' : 'faint');
        at(swipes, i).set(fo * lv);
        if (i > 0) at(arrows, i - 1).set(ramp(lv, 0, 0.5), 0);
      }
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
