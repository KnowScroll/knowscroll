import { at, sum } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { toneOf, type PictureOf } from './common';

type StatementPicture = PictureOf<'statement'>;

/**
 * Statement: three forms of typographic picture. A number: huge serif figure with a marker swipe behind it, what it is
 * written below, and a figure pointing at it. A quote: set large in serif with an inked opening mark, the speaker and
 * where underneath. A list: a dot per item, the label and its note both written out; the lit items take the accent and
 * the rest recede. (Round 5's `MIXKINDS.statement`.)
 */
export function drawStatement(
  svg: SVGSVGElement,
  pic: StatementPicture,
  states: StateList,
  env: DrawEnv,
): StyledDrawing {
  const st = pic.statement;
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
  const dispose = (): void => svg.replaceChildren();
  const audit = (scale?: number): string[] => k.audit(scale);

  if (st.form === 'number') {
    const tone = toneOf(st.tone);
    const cx = 230;
    const maxW = 238;
    const num = k.text('labels', st.value, {
      x: cx,
      y: 0,
      size: 84,
      font: 'serif',
      weight: 700,
      maxW,
      lines: 1,
      min: 22,
      halo: false,
      tone: tone ?? 'ink',
    });
    const nh = num.size * 1.3; // height of the figure's block (its box, not just the digits)
    const lab = k.text('labels', st.label, { x: cx, y: 0, size: 18, maxW, lines: 3, min: 15, lh: 1.15, tone: 'ink' });
    const content = nh + 8 + lab.height;
    const H = k.finish(Math.max(236, Math.min(360, content + 70)));
    const top = (H - content) / 2 - 2;
    num.move(cx, top + num.size * 1.0, 'middle');
    const nb = num.box();
    lab.move(cx, nb.y + nb.height + 8 + lab.ascent, 'middle');
    const sw = k.swipe(
      { x: nb.x, y: nb.y + nb.height * 0.12, width: nb.width, height: nb.height * 0.8 },
      { color: tone === 'warm' ? pal.warmSee : tone === 'cool' ? pal.coolSee : undefined },
    );
    const mid = nb.y + nb.height / 2;
    const fh = Math.min(132, Math.max(96, H - 90));
    const feet = Math.min(H - 14, mid + fh * 0.74 + 6);
    k.figure(46, feet, fh, 'point');
    k.el(
      'path',
      {
        d: k.penFor('gr').line(14, feet + 3, 84, feet + 3),
        stroke: pal.ink2,
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        fill: 'none',
      },
      k.layer('lines'),
    );
    return {
      height: H,
      caption: pic.caption,
      update() {
        sw.set(1);
      },
      pulse: (id) => k.emphasise(id),
      audit,
      dispose,
    };
  }

  if (st.form === 'quote') {
    const X = 26;
    const maxW = 312;
    const where = [st.work, st.year].filter(Boolean).join(', ');
    // the largest serif size that keeps the whole quotation within the plate
    let q: Label | null = null;
    const room = 360 - 92 - (where ? 84 : 58);
    for (let sz = 24; sz >= 16; sz -= 1) {
      q = k.text('labels', st.text, {
        x: X,
        y: 0,
        anchor: 'start',
        size: sz,
        font: 'serif',
        weight: 400,
        maxW,
        lines: 30,
        min: sz,
        lh: 1.28,
        halo: false,
        tone: 'ink',
      });
      if (q.height <= room || sz === 16) break;
      q.el.remove();
    }
    if (!q) throw new Error('statement: no quotation');
    q.move(X, 92 + q.ascent, 'start');
    const wy = 92 + q.height + 14;
    const who = k.text('labels', `— ${st.who}`, {
      x: X,
      y: 0,
      anchor: 'start',
      size: 18,
      maxW,
      lines: 2,
      min: 15,
      tone: 'ink',
    });
    who.move(X, wy + who.ascent, 'start');
    const wk = where
      ? k.text('labels', where, { x: X, y: 0, anchor: 'start', size: 15, maxW, lines: 2, min: 14, tone: 'ink2' })
      : null;
    if (wk) {
      wk.move(X, wy + who.height + 4 + wk.ascent, 'start');
      // The real boxes of a serif face are taller than the line height: keep the two lines from touching.
      const gap = who.box().y + who.box().height + 1 - wk.box().y;
      if (gap > 0) wk.move(X, wy + who.height + 4 + wk.ascent + gap, 'start');
    }
    const bottom = Math.max(wy + who.height + (wk ? 4 + wk.height : 0), wk ? wk.box().y + wk.box().height : 0);
    const H = k.finish(Math.max(220, bottom + 22));
    // the opening quotation mark: two inked commas in the accent colour
    const mk = (x: number, y: number, r: number): void => {
      const pen = k.penFor(`qm${x}`);
      const stroke = pal.accent === 'marker' ? pal.ink : pal.acc;
      k.el('path', { d: pen.circle(x, y, r, 0.5), fill: pal.acc, stroke, 'stroke-width': 1.6 }, k.layer('shapes'));
      k.el(
        'path',
        {
          d: pen.curve(
            [
              [x + r * 0.85, y - r * 0.1],
              [x + r * 1.15, y - r * 1.9],
              [x + r * 0.1, y - r * 3.1],
            ],
            0.3,
          ),
          fill: 'none',
          stroke,
          'stroke-width': r * 0.95,
          'stroke-linecap': 'round',
        },
        k.layer('shapes'),
      );
    };
    mk(X + 6, 62, 8);
    mk(X + 32, 62, 8);
    const sw = k.swipe(who.box());
    return {
      height: H,
      caption: pic.caption,
      update() {
        sw.set(1);
      },
      pulse: (id) => k.emphasise(id),
      audit,
      dispose,
    };
  }

  // list
  const items = st.items;
  const n = items.length;
  const X = 52;
  const maxW = 360 - X - 12;
  let built: { labs: Label[]; notes: (Label | null)[]; hs: number[] } | null = null;
  for (const [ls, ns] of [
    [17, 15],
    [16.5, 14.5],
    [16, 14.5],
    [15.5, 14.5],
    [15, 14],
  ] as const) {
    const labs = items.map((it) =>
      k.text('labels', it.label, {
        x: X,
        y: 0,
        anchor: 'start',
        size: ls,
        maxW,
        lines: 2,
        min: ls,
        lh: 1.1,
        tone: 'ink',
      }),
    );
    const notes = items.map((it) =>
      it.note
        ? k.text('labels', it.note, {
            x: X,
            y: 0,
            anchor: 'start',
            size: ns,
            maxW,
            lines: 4,
            min: ns,
            lh: 1.12,
            tone: 'ink2',
          })
        : null,
    );
    const hs = items.map((_, i) => at(labs, i).height + (at(notes, i) ? 6 + (at(notes, i)?.height ?? 0) : 0) + 20);
    built = { labs, notes, hs };
    if (sum(hs) + 16 <= 352) break;
    if (ls !== 15) {
      labs.forEach((l) => l.el.remove());
      notes.forEach((l) => l?.el.remove());
    }
  }
  if (!built) throw new Error('statement: no list');
  const { labs, notes } = built;
  let hs = built.hs;
  const H = k.finish(Math.max(220, sum(hs) + 16));
  const extra = Math.max(0, H - 16 - sum(hs));
  hs = hs.map((h) => h + Math.min(extra / n, 26));
  const total = sum(hs);
  let y = (H - total) / 2;
  const dots: Part[] = [];
  const swipes: Swipe[] = [];
  items.forEach((it, i) => {
    const lab = at(labs, i);
    const note = at(notes, i);
    const content = lab.height + (note ? 6 + note.height : 0);
    const top = y + (at(hs, i) - content) / 2;
    lab.move(X, top + lab.ascent, 'start');
    if (note) note.move(X, top + lab.height + 6 + note.ascent, 'start');
    const cy = top + lab.size * 0.56;
    dots.push(
      k.part(it.id, { d: k.penFor(it.id).circle(26, cy, 9 * Math.sqrt(k.ts), 0.8), tone: toneOf(it.tone), level: 1 }),
    );
    swipes.push(k.swipe(lab.box()));
    y += at(hs, i);
    if (i < n - 1)
      k.el(
        'path',
        {
          d: k.penFor(`dv${i}`).line(14, y, 346, y, 0.6),
          stroke: pal.rule,
          'stroke-width': 1.6,
          'stroke-dasharray': '1 5',
          'stroke-linecap': 'round',
          fill: 'none',
        },
        k.layer('back'),
      );
  });
  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const any = tl.blend(w, (b) => (at(tl.info, b).lit.size > 0 ? 1 : 0));
      items.forEach((it, i) => {
        const fo = tl.blend(w, (b) => (at(tl.info, b).lit.has(it.id) ? 1 : 0));
        at(dots, i).set(1, fo);
        at(swipes, i).set(fo);
        at(labs, i).tone(fo > 0.5 ? 'acc' : any > 0.5 ? 'ink2' : 'ink');
        at(notes, i)?.tone(any > 0.5 && fo < 0.5 ? 'faint' : 'ink2');
      });
    },
    pulse: (id) => k.emphasise(id),
    audit,
    dispose,
  };
}
