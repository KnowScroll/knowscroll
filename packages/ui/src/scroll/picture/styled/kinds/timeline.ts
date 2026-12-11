import { isSketch } from '../../../model';
import { at, clamp, ease, f1, lerp } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { Box, DrawEnv, Label, Part, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { focusFn, toneOf, type PictureOf } from './common';
import { sketchNote } from './layout';
import { timeSpots } from './plot';

type TimelinePicture = PictureOf<'timeline'>;

/**
 * Timeline: when things happen, or how long each lasts next to the others, with time running down the plate so the labels
 * get the width. A thin ink axis with an arrow down and a tick at each true place, a dot or a thick bar for each item that
 * draws on as the reader reaches it, the label with its date (`when`) under it and, where the plate has room, its note. Labels
 * that would touch are spread apart with a pencil link back to their mark. A marker travels down the line to the item the
 * reader has come to. Undated, the plate says "sketch, not to scale". (Round 5's `MIXKINDS.timeline`, round 6's lettering.
 * Places come from `timeSpots`: the dates when the axis gives them, else the items' order and `length`.)
 */
export function drawTimeline(svg: SVGSVGElement, pic: TimelinePicture, states: StateList, env: DrawEnv): StyledDrawing {
  const items = pic.items;
  const N = items.length;
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
    H: 360,
  });
  const pal = k.pal;
  const tl = makeTimeline(states);
  const ids = items.map((it) => it.id);
  const sketch = isSketch(pic);
  const dated = !sketch;
  const AX = 30;
  const COL = 52;
  const LX = 76;
  const GAP = 12;
  // ---- label blocks first: how tall the plate must be depends on them
  const whenOf = (it: (typeof items)[number]): string | undefined =>
    it.when ??
    (dated && it.at !== undefined ? (it.until === undefined ? it.at : `${it.at} to ${it.until}`) : undefined);
  const mkLabs = (merge: boolean): Label[] =>
    items.map((it) => {
      const when = whenOf(it);
      return k.text('labels', merge && when ? `${it.label} (${when})` : it.label, {
        x: LX,
        y: 0,
        size: 16.5,
        anchor: 'start',
        maxW: 276,
        lines: 2,
        min: 14.5,
        own: it.id,
      });
    });
  let labs = mkLabs(false);
  let whens: (Label | null)[] = items.map((it) => {
    const when = whenOf(it);
    return when
      ? k.text('labels', when, { x: LX, y: 0, size: 15, anchor: 'start', tone: 'faint', maxW: 276, lines: 1, min: 14 })
      : null;
  });
  // a note under each label when everything fits; otherwise the notes stay out of the plate (they are in the text version)
  let notes: (Label | null)[] = items.map((it) =>
    it.note
      ? k.text('labels', it.note, {
          x: LX,
          y: 0,
          size: 14.5,
          anchor: 'start',
          tone: 'faint',
          maxW: 276,
          lines: 2,
          min: 14,
          lh: 1.1,
        })
      : null,
  );
  // the real height of a label: the nominal one is too small in some faces
  const boxH = (l: Label): number => l.box().height;
  const heightsWith = (): number[] =>
    items.map((_, i) => {
      const w = at(whens, i);
      const n = at(notes, i);
      return boxH(at(labs, i)) + (w ? 4 + boxH(w) : 0) + (n ? 8 + boxH(n) : 0);
    });
  const need = (): number => heightsWith().reduce((a, b) => a + b, 0) + GAP * Math.max(0, N - 1) + 32 + 40;
  if (need() > 360) {
    for (const n of notes) n?.el.remove();
    notes = notes.map(() => null);
  }
  if (need() > 360) {
    // still too tall: the dates move into the labels
    for (const l of labs) l.el.remove();
    for (const w of whens) w?.el.remove();
    labs = mkLabs(true);
    whens = whens.map(() => null);
  }
  const H = Math.round(Math.max(300, Math.min(360, need() + 24)));
  k.finish(H);
  const PY0 = 50;
  const PY1 = H - 38;

  // ---- places on the line
  const ty = (v: number): number => PY0 + 8 + clamp(v) * (PY1 - PY0 - 16);
  const pos = timeSpots(items, pic.axis).map((s) => {
    const y0 = ty(s.from);
    const y1 = s.kind === 'span' ? Math.max(ty(s.to), y0 + 4) : y0;
    return { kind: s.kind, y0, y1, mid: (y0 + y1) / 2 };
  });

  // ---- the axis: a thin ink line with an arrow down, and a tick at each true place
  const arrow = k.penFor('axis').arrow(
    [
      [AX, PY0 - 6],
      [AX, PY1 + 10],
    ],
    { head: 9 },
  );
  k.el(
    'path',
    { d: arrow.shaft, fill: 'none', stroke: pal.ink2, 'stroke-width': 2.2, 'stroke-linecap': 'round' },
    k.layer('shapes'),
  );
  k.el(
    'path',
    {
      d: arrow.head,
      fill: 'none',
      stroke: pal.ink2,
      'stroke-width': 2.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    k.layer('shapes'),
  );
  const ticks = pos.map((q) =>
    (q.kind === 'span' ? [q.y0, q.y1] : [q.y0]).map((y) =>
      k.el(
        'path',
        {
          d: `M${AX - 5} ${f1(y)}L${AX + 5} ${f1(y)}`,
          stroke: pal.pencil,
          'stroke-width': 2,
          'stroke-linecap': 'round',
          fill: 'none',
        },
        k.layer('shapes'),
      ),
    ),
  );
  const axisLab = k.text('labels', pic.axis?.label ?? 'Time', {
    x: 8,
    y: 22 + (k.ts - 1) * 15,
    size: 16,
    anchor: 'start',
    tone: 'ink2',
    maxW: 330,
    lines: 1,
  });

  // ---- marks in the item column: a dot, or a thick bar that draws on
  const parts: Part[] = items.map((it, i) => {
    const q = at(pos, i);
    const pg = k.penFor(it.id);
    const tone = toneOf(it.tone);
    if (q.kind === 'span') {
      const g = Math.min(6.5, (q.y1 - q.y0) / 3.2); // a small gap keeps neighbouring bars apart
      return k.part(it.id, { kind: 'line', d: pg.line(COL, q.y0 + g, COL, q.y1 - g, 0.5), width: 9, tone });
    }
    return k.part(it.id, { kind: 'fill', d: pg.circle(COL, q.y0, 7, 0.5), width: 2.2, tone });
  });
  const ball = k.el(
    'circle',
    { r: 6.4, fill: pal.acc, stroke: pal.ink, 'stroke-width': 2.2, opacity: 0 },
    k.layer('top'),
  );

  // ---- label blocks, spread so that none touch (all states at once)
  const hts = heightsWith();
  const top = items.map((_, i) => at(pos, i).mid - at(hts, i) / 2);
  for (let i = 1; i < N; i += 1) top[i] = Math.max(at(top, i), at(top, i - 1) + at(hts, i - 1) + GAP);
  const limit = H - 34;
  if (N && at(top, N - 1) + at(hts, N - 1) > limit) {
    top[N - 1] = limit - at(hts, N - 1);
    for (let i = N - 2; i >= 0; i -= 1) top[i] = Math.min(at(top, i), at(top, i + 1) - at(hts, i) - GAP);
  }
  const first = 32 + (k.ts - 1) * 15;
  if (N && at(top, 0) < first) {
    top[0] = first;
    for (let i = 1; i < N; i += 1) top[i] = Math.max(at(top, i), at(top, i - 1) + at(hts, i - 1) + GAP);
  }
  labs.forEach((l, i) => {
    l.move(LX, 0, 'start');
    l.move(LX, at(top, i) - l.box().y, 'start');
    const w = at(whens, i);
    const n = at(notes, i);
    // each line sits under the one above by their real boxes
    const under = (line: Label, above: Box, gap: number): Box => {
      line.move(LX, 0, 'start');
      const b = line.box();
      line.move(LX, above.y + above.height + gap - b.y, 'start');
      return line.box();
    };
    let bottom = l.box();
    if (w) bottom = under(w, bottom, 4);
    if (n) under(n, bottom, w ? 4 : 8);
  });
  // the labels have their final places: now the note can keep clear of them
  const note = sketch
    ? sketchNote(
        k,
        [
          axisLab,
          ...labs,
          ...whens.filter((w): w is Label => w !== null),
          ...notes.filter((n): n is Label => n !== null),
        ],
        H,
        pic,
      )
    : null;
  // pencil links from a mark to its label when the label sits away from it
  const links = items.map((it, i) => {
    const q = at(pos, i);
    const cy = at(top, i) + at(hts, i) / 2;
    const y0 = clamp(cy, q.y0, q.y1);
    if (Math.abs(cy - y0) < 9) return null;
    return k.el(
      'path',
      {
        d: k.penFor(`lk${it.id}`).line(COL + 11, y0, LX - 8, cy, 1.2),
        fill: 'none',
        stroke: pal.ink2,
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
        'stroke-dasharray': '1 4.5',
      },
      k.layer('shapes'),
    );
  });
  const swipes: Swipe[] = labs.map((l) => k.swipe(l.box()));

  // ---- per frame
  const sequential = (state: number): number => (at(tl.info, state).upTo !== undefined ? 1 : 0);
  return {
    height: H,
    caption: note ? (note.caption ?? pic.caption) : pic.caption,
    update(w: Tween) {
      const p = tl.reachedAt(w, N);
      const reach = items.map((_, i) => clamp(p - i));
      // the marker: from where the last item ended to where this one ends
      const i = clamp(Math.ceil(p - 1e-9) - 1, 0, Math.max(0, N - 1));
      const r = clamp(p - i);
      const prevY = i > 0 ? at(pos, i - 1).y1 : at(pos, 0).y0;
      const by = lerp(prevY, at(pos, i).y1, ease(r));
      items.forEach((_, j) => {
        const q = at(pos, j);
        const lev = at(reach, j);
        const f = tl.blend(w, focusFn(tl.info, ids, j));
        if (q.kind === 'span') {
          let L = lev;
          if (lev > 0 && lev < 1 && j === i) L = clamp((by - q.y0) / (q.y1 - q.y0 || 1));
          at(parts, j).set(lev <= 0 ? 0 : lev >= 1 ? 1 : L, f);
        } else at(parts, j).set(ease(lev), f);
        for (const t of at(ticks, j)) t.setAttribute('stroke', lev > 0.5 ? pal.ink2 : pal.pencil);
        at(links, j)?.setAttribute('opacity', (0.35 + 0.65 * ease(lev)).toFixed(2));
        at(labs, j).tone(f > 0.5 && lev > 0.3 ? 'acc' : lev > 0.5 ? 'ink' : 'faint');
        at(whens, j)?.tone(lev > 0.5 ? 'ink2' : 'faint');
        at(notes, j)?.tone(lev > 0.5 ? 'ink2' : 'faint');
        at(swipes, j).set(f * (lev > 0 ? 1 : 0) * clamp((lev - 0.3) / 0.5));
      });
      // the marker shows where the reader has come to: not while the whole picture is shown
      ball.setAttribute('cx', String(COL));
      ball.setAttribute('cy', by.toFixed(1));
      ball.setAttribute('opacity', (clamp(p * 5) * tl.blend(w, sequential)).toFixed(2));
      ball.setAttribute('fill', pal.acc);
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
