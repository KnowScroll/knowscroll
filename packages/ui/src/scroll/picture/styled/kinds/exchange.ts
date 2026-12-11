import { at, clamp, lerp } from '../util';
import { startPen } from '../pen';
import { makeTimeline } from '../timeline';
import type { DrawEnv, Label, Part, Pen, StateList, StyledDrawing, Swipe, Tween } from '../types';
import { focusFn, type PictureOf } from './common';

type ExchangePicture = PictureOf<'exchange'>;
type Party = ExchangePicture['parties'][number];

/** Where the lanes of two parties and of three stand, across the 360-unit plate. */
export function partyColumns(count: number): readonly number[] {
  return count === 2 ? [66, 294] : [54, 180, 306];
}

/** The head of a party that is not a person: a window, a server, a building. */
function iconPath(icon: Exclude<Party['icon'], undefined>, x: number, t: number, ih: number, pen: Pen['pen']): string {
  if (icon === 'window')
    return (
      pen.rect(x - 23, t, 46, ih - 2, 5) +
      pen.line(x - 23, t + 10, x + 23, t + 10) +
      pen.line(x - 16, t + 5, x - 15.5, t + 5.2) +
      pen.line(x - 10, t + 5, x - 9.5, t + 5.2)
    );
  if (icon === 'server')
    return (
      pen.rect(x - 21, t, 42, 15, 4) +
      pen.rect(x - 21, t + 19, 42, 15, 4) +
      pen.line(x - 13, t + 7.5, x - 5, t + 7.5) +
      pen.line(x - 13, t + 26.5, x - 5, t + 26.5) +
      pen.line(x + 11, t + 7.5, x + 12, t + 7.5) +
      pen.line(x + 11, t + 26.5, x + 12, t + 26.5)
    );
  if (icon === 'building')
    return (
      pen.poly(
        [
          [x - 25, t + 11],
          [x, t],
          [x + 25, t + 11],
          [x - 25, t + 11],
        ],
        false,
        0.6,
      ) +
      pen.line(x - 24, t + 33, x + 24, t + 33) +
      [-15, -5, 5, 15].map((d) => pen.line(x + d, t + 16, x + d, t + 29, 0.5)).join('')
    );
  return '';
}

interface Head {
  readonly p: Party;
  readonly i: number;
  readonly x: number;
  readonly part: Part | null;
  readonly fig: SVGGElement | null;
  readonly lab: Label;
  sw: Swipe | null;
  readonly warn: boolean;
}

interface Mark {
  readonly i: number;
  readonly from: number;
  readonly to: number;
  readonly part: Part;
  readonly lab: Label;
  readonly sw: Swipe;
  readonly cross: SVGGElement | null;
  readonly lock: SVGGElement | null;
  readonly eye: SVGGElement | null;
}

const ramp01 = (v: number): number => clamp(v * 1.6 - 0.3);

/**
 * Exchange: two or three parties stand side by side, each a head (a person, a window, a server, a building) over a dotted
 * lane, and the messages run down between them, one arrow a row with its label above. A message can go both ways, carry a
 * padlock, be watched by the party with a role (an eye, open or crossed out), or stop short at a party with a cross. A
 * party shows ink once a message touches it. (Round 6's `MIXKINDS.exchange`; the prototype's packet that travelled the
 * arrow in focus is left out.)
 */
export function drawExchange(svg: SVGSVGElement, pic: ExchangePicture, states: StateList, env: DrawEnv): StyledDrawing {
  const k = startPen(svg, {
    style: env.style,
    dark: env.dark,
    accent: env.accent,
    seed: env.seed,
    textScale: env.textScale,
  });
  const pal = k.pal;
  const el: Pen['el'] = (tag, attrs, parent) => k.el(tag, attrs, parent);
  const tl = makeTimeline(states);
  const P = pic.parties;
  const M = pic.messages;
  const N = M.length;
  const xs = partyColumns(P.length);
  const px = (id: string): number =>
    at(
      xs,
      Math.max(
        0,
        P.findIndex((p) => p.id === id),
      ),
    );
  const warnIndex = P.findIndex((p) => p.role !== undefined);
  const warnParty = warnIndex >= 0 ? at(P, warnIndex) : null;
  const lanes = k.layer('back');

  // ---------------------------------------------------------------- heads: an icon and a name under it
  const top = 8;
  const ih = 36;
  const heads: Head[] = P.map((p, i) => {
    const x = at(xs, i);
    const pen = k.penFor(`head:${p.id}`);
    const warn = p.role !== undefined;
    let part: Part | null = null;
    let fig: SVGGElement | null = null;
    const icon = p.icon ?? 'person';
    if (icon === 'person') {
      fig = k.figure(x, top + ih, ih + 2, 'stand');
      fig.setAttribute('data-part', p.id);
    } else {
      part = k.part(p.id, {
        kind: 'line',
        d: iconPath(icon, x, top, ih, pen),
        width: 2.8,
        tone: warn ? 'warm' : undefined,
      });
    }
    const maxW = Math.min(112, 2 * Math.min(x, 360 - x) - 8);
    const lab = k.text('labels', p.label, {
      x,
      y: top + ih + 19,
      size: 16,
      maxW,
      lines: 3,
      min: 14,
      anchor: 'middle',
      tone: 'faint',
    });
    return { p, i, x, part, fig, lab, sw: null, warn };
  });
  let headBottom = 0;
  heads.forEach((h) => {
    const b = h.lab.box();
    headBottom = Math.max(headBottom, b.y + b.height);
    h.sw = k.swipe(b);
  });
  headBottom += 6;

  // ---------------------------------------------------------------- rows: a label above an arrow, one row per message
  const labs = M.map((m) => {
    const xa = px(m.from);
    const xb = px(m.to);
    const span = Math.abs(xb - xa);
    return k.text('labels', m.label, {
      x: (xa + xb) / 2,
      y: 0,
      size: 16,
      maxW: Math.min(230, span + 44, 2 * Math.min((xa + xb) / 2, 360 - (xa + xb) / 2) - 10),
      lines: 2,
      min: 14,
      anchor: 'middle',
      tone: 'faint',
    });
  });
  const build = (gapA: number, gapB: number): { rows: { top: number; ay: number }[]; end: number } => {
    let y = headBottom + 4;
    const rows: { top: number; ay: number }[] = [];
    M.forEach((m, i) => {
      const L = at(labs, i);
      const r = { top: y, ay: y + L.size * 0.85 + (L.rows - 1) * L.size * L.lh + gapA };
      y = r.ay + gapB + (m.eye && warnParty ? 9 : m.locked ? 3 : 0);
      rows.push(r);
    });
    return { rows, end: y };
  };
  let lay = build(14, 18);
  if (lay.end > 354) lay = build(11, 14);
  if (lay.end > 354) lay = build(10, 11);
  // spread the rows over spare height so the plate is not left half empty
  if (lay.end < 312 && N > 1) {
    const extra = Math.min(14, (312 - lay.end) / N);
    lay = build(14 + extra * 0.4, 18 + extra * 0.6);
  }
  const H = k.finish(Math.max(220, lay.end + 4));
  // lanes
  heads.forEach((h) => {
    el(
      'path',
      {
        d: k.pen.line(h.x, headBottom, h.x, H - 6, 1.4),
        fill: 'none',
        stroke: pal.pencil,
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
        'stroke-dasharray': '1 7',
        opacity: h.warn ? 0.9 : 0.6,
      },
      lanes,
    );
  });

  // ---------------------------------------------------------------- arrows, padlocks, eyes, crosses
  const marks: Mark[] = M.map((m, i) => {
    const r = at(lay.rows, i);
    const y = r.ay;
    const xa = px(m.from);
    const xb = px(m.to);
    const dir = Math.sign(xb - xa) || 1;
    const sx = xa + dir * 6;
    const stopX = m.stopAt !== undefined ? px(m.stopAt) : null;
    const ex = stopX !== null ? stopX - dir * 12 : xb - dir * 7;
    const pen = k.penFor(`msg:${m.id}`);
    const a = pen.arrow(
      [
        [sx, y],
        [ex, y],
      ],
      { head: 9 },
    );
    const back =
      m.both && stopX === null
        ? pen.arrow(
            [
              [ex, y],
              [sx, y],
            ],
            { head: 9 },
          ).head
        : '';
    const head = stopX !== null ? '' : a.head + back;
    const part = k.part(m.id, { kind: 'line', d: a.shaft, ...(head ? { head } : {}), width: 2.6 });
    // the label sits just above the arrow, centred between the two lanes
    const lab = at(labs, i);
    lab.move((xa + xb) / 2, r.top + lab.size * 0.85, 'middle');
    const sw = k.swipe(lab.box());
    // cross where the message is stopped
    let cross: SVGGElement | null = null;
    if (stopX !== null) {
      cross = el('g', { opacity: 0 }, k.layer('top'));
      const c = ex + dir * 7;
      el(
        'path',
        {
          d: `M${c - 6} ${y - 6}L${c + 6} ${y + 6}M${c + 6} ${y - 6}L${c - 6} ${y + 6}`,
          fill: 'none',
          stroke: pal.warm,
          'stroke-width': 3,
          'stroke-linecap': 'round',
        },
        cross,
      );
    }
    // padlock on the arrow
    let lock: SVGGElement | null = null;
    if (m.locked) {
      const lockX = lerp(sx, ex, m.eye && warnParty ? 0.27 : 0.5);
      lock = el('g', { opacity: 0 }, k.layer('top'));
      el(
        'path',
        {
          d: `M${lockX - 3.5} ${y - 1}V${y - 5}a3.5 3.5 0 0 1 7 0V${y - 1}`,
          fill: 'none',
          stroke: pal.ink,
          'stroke-width': 2,
          'stroke-linecap': 'round',
        },
        lock,
      );
      el(
        'rect',
        {
          x: lockX - 6.5,
          y: y - 1.5,
          width: 13,
          height: 10,
          rx: 2,
          fill: pal.paper,
          stroke: pal.ink,
          'stroke-width': 2,
        },
        lock,
      );
      el('circle', { cx: lockX, cy: y + 3.5, r: 1.3, fill: pal.ink }, lock);
    }
    // the eavesdropper's eye on its lane
    let eye: SVGGElement | null = null;
    if (m.eye && warnParty) {
      const ex0 = px(warnParty.id);
      const ey = y + 10;
      eye = el('g', { opacity: 0 }, k.layer('top'));
      el(
        'path',
        {
          d: `M${ex0 - 9} ${ey}Q${ex0} ${ey - 8} ${ex0 + 9} ${ey}Q${ex0} ${ey + 8} ${ex0 - 9} ${ey}Z`,
          fill: pal.paper,
          stroke: pal.warm,
          'stroke-width': 1.8,
          'stroke-linejoin': 'round',
        },
        eye,
      );
      el('circle', { cx: ex0, cy: ey, r: 2.4, fill: pal.warm }, eye);
      if (m.eye === 'blind')
        el(
          'path',
          {
            d: `M${ex0 - 10} ${ey + 7}L${ex0 + 10} ${ey - 7}`,
            stroke: pal.warm,
            'stroke-width': 2.4,
            'stroke-linecap': 'round',
          },
          eye,
        );
    }
    return {
      i,
      from: P.findIndex((p) => p.id === m.from),
      to: P.findIndex((p) => p.id === m.to),
      part,
      lab,
      sw,
      cross,
      lock,
      eye,
    };
  });

  const messageIds = M.map((m) => m.id);
  return {
    height: H,
    caption: pic.caption,
    update(w: Tween) {
      const R = tl.reachedAt(w, N);
      const litF = (id: string): number => tl.blend(w, (s) => (at(tl.info, s).lit.has(id) ? 1 : 0));
      const partyLv = P.map(() => 0);
      marks.forEach((mk) => {
        const lv = clamp(R - mk.i);
        const fc = tl.blend(w, focusFn(tl.info, messageIds, mk.i)) * (lv > 0 ? 1 : 0);
        mk.part.set(lv, fc);
        mk.lab.tone(lv < 0.5 ? 'faint' : fc > 0.5 ? 'acc' : 'ink');
        mk.sw.set(fc * ramp01(lv));
        const opacity = ramp01(lv).toFixed(2);
        mk.cross?.setAttribute('opacity', opacity);
        mk.lock?.setAttribute('opacity', opacity);
        mk.eye?.setAttribute('opacity', opacity);
        for (const ix of [mk.from, mk.to]) if (ix >= 0) partyLv[ix] = Math.max(at(partyLv, ix), lv);
        if (mk.eye && warnIndex >= 0) partyLv[warnIndex] = Math.max(at(partyLv, warnIndex), lv);
      });
      heads.forEach((h) => {
        const lv = at(partyLv, h.i);
        const fc = litF(h.p.id) * (lv > 0 ? 1 : 0);
        if (h.part) h.part.set(lv, fc);
        else h.fig?.setAttribute('opacity', (0.22 + 0.78 * clamp(lv * 1.4)).toFixed(2));
        h.lab.tone(lv < 0.4 ? 'faint' : fc > 0.5 ? 'acc' : h.warn ? 'warm' : 'ink');
        h.sw?.set(fc * lv);
      });
    },
    pulse: (id) => k.emphasise(id),
    audit: (scale) => k.audit(scale),
    dispose() {
      svg.replaceChildren();
    },
  };
}
