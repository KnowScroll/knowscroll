import type { Picture } from '@knowscroll/scroll-model';
import { at, lerp } from '../util';
import type { StateInfo, Timeline } from '../timeline';
import type { Label, Palette, Part, Pen, ToneName, Tween } from '../types';

/**
 * What the drawers of the five core kinds share (the helpers at the top of the prototype's `kind-core.js`): tones, which
 * item a state is about, a numbered blob, a tint, a probe that wraps text with the real font, and number formatting.
 */

/** One kind of picture, narrowed. */
export type PictureOf<K extends Picture['kind']> = Extract<Picture, { kind: K }>;

export const toneOf = (t: string | undefined): 'warm' | 'cool' | undefined =>
  t === 'warm' || t === 'cool' ? t : undefined;

/** The focus weight (0 or 1) of item i (ids[i]) in a state: lit if the state lights some ids, else the newest reached item. */
export const focusFn =
  (info: readonly StateInfo[], ids: readonly string[], i: number, alias?: (i: number) => readonly string[]) =>
  (state: number): number => {
    const c = at(info, state);
    if (c.lit.size > 0) return (alias ? alias(i) : [at(ids, i)]).some((id) => c.lit.has(id)) ? 1 : 0;
    return c.upTo !== undefined && Math.min(c.upTo, ids.length) === i + 1 ? 1 : 0;
  };

/** The item the picture is about at a position: strongest focus, else (if the state counts items) the newest reached, else -1. */
export function currentOf(
  tl: Timeline,
  w: Tween,
  ids: readonly string[],
  reachedNow: number,
  alias?: (i: number) => readonly string[],
): number {
  let best = -1;
  let bw = 0.35;
  ids.forEach((_, i) => {
    const weight = tl.blend(w, focusFn(tl.info, ids, i, alias));
    if (weight > bw) {
      bw = weight;
      best = i;
    }
  });
  if (best >= 0) return best;
  if (at(tl.info, tl.beat(w)).upTo !== undefined)
    return Math.max(0, Math.min(ids.length - 1, Math.ceil(reachedNow - 1e-6) - 1));
  return -1;
}

/**
 * Sets one label under another by their real boxes: if the top of `lower`'s box is not at least `air` units under the
 * bottom of `upper`'s, `lower` moves down by what is missing. Labels are first placed by line estimates (rows times size
 * times line height), and the real box of a face is taller than that and differs between faces and platforms (a serif's
 * ascent and descent, rounded at the pixel size the browser draws it at), so wherever two lines are meant not to touch
 * the placement is checked against the boxes. `air` also covers the drawing being shown at the reader's scale, where the
 * same boxes differ by a fraction of a unit from the ones measured here at plate scale (`pen.ts`).
 */
export function clearBelow(upper: Label, lower: Label, air = 2): void {
  const above = upper.box();
  const below = lower.box();
  const missing = above.y + above.height + air - below.y;
  if (missing <= 0) return;
  lower.move(parseFloat(lower.el.getAttribute('x') ?? '0'), parseFloat(lower.el.getAttribute('y') ?? '0') + missing);
}

export const labTone = (level: number, focus: number, tone: 'warm' | 'cool' | undefined): ToneName =>
  focus > 0.5 ? 'acc' : level < 0.5 ? 'faint' : tone === 'warm' || tone === 'cool' ? tone : 'ink';

export interface NumBlob {
  readonly part: Part;
  readonly num: Label;
  set(level: number, focus: number): void;
}

/** A numbered blob: part + number text. */
export function numBlob(
  k: Pen,
  id: string,
  cx: number,
  cy: number,
  r: number,
  num: number,
  tone: 'warm' | 'cool' | undefined,
): NumBlob {
  const pen = k.penFor(id);
  const part = k.part(id, { d: pen.circle(cx, cy, r, 0.8), tone });
  const t = k.text('labels', String(num), {
    x: cx,
    y: cy + 5.2 * k.ts,
    size: 15,
    font: 'serif',
    weight: 700,
    anchor: 'middle',
    halo: false,
    own: id,
    tone: 'faint',
  });
  return {
    part,
    num: t,
    set(level, focus) {
      part.set(level, focus);
      t.tone(focus > 0.5 && level > 0.3 ? 'onAcc' : level > 0.5 ? (tone ? 'ink' : 'onInk') : 'faint');
    },
  };
}

/** Solid blend of two #rrggbb colours (t of b over a): an opaque pale tint so text on it keeps its contrast. */
export function mixHex(a: string, b: string, t: number): string {
  const channels = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = channels(a);
  const y = channels(b);
  return `#${x
    .map((v, i) =>
      Math.round(lerp(v, at(y, i), t))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export const accTint = (pal: Palette): string =>
  mixHex(pal.paper, pal.acc, pal.dark ? 0.26 : pal.accent === 'marker' ? 0.5 : 0.17);

/** Number formatting for chart values: thousands separators, at most the source's decimals. */
export function fmt(value: string): string {
  const n = Number(value.replace(/,/g, ''));
  if (!Number.isFinite(n)) return value;
  const dec = (value.split('.')[1] ?? '').length;
  return n.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export interface Probe {
  /** The width of `str` at `size`. */
  w(str: string, size: number, o?: { readonly serif?: boolean; readonly weight?: number }): number;
  /** Wraps to `width`; `ok` is whether every single word fits (a word is never cut). */
  wrapN(str: string, size: number, width: number): { rows: string[]; ok: boolean };
  /** A word wider than the width is cut with a hyphen (last resort, only where a word cannot fit at the smallest size). */
  hyph(str: string, size: number, width: number): string;
}

/** A probe for measuring and wrapping text with the real font before anything is drawn. */
export function probeOf(k: Pen): Probe {
  const w: Probe['w'] = (str, size, o) => k.measure(str, size, o);
  const wrapN: Probe['wrapN'] = (str, size, width) => {
    const out: string[] = [];
    let cur = '';
    let ok = true;
    for (const word of str.split(/\s+/)) {
      if (w(word, size) > width) ok = false;
      const c = cur ? `${cur} ${word}` : word;
      if (cur && w(c, size) > width) {
        out.push(cur);
        cur = word;
      } else cur = c;
    }
    if (cur) out.push(cur);
    return { rows: out, ok };
  };
  const hyph: Probe['hyph'] = (str, size, width) =>
    str
      .split(/\s+/)
      .map((word) => {
        if (w(word, size) <= width) return word;
        const parts: string[] = [];
        let rest = word;
        while (w(rest, size) > width && rest.length > 2) {
          let m = rest.length - 1;
          while (m > 1 && w(`${rest.slice(0, m)}-`, size) > width) m -= 1;
          parts.push(`${rest.slice(0, m)}-`);
          rest = rest.slice(m);
        }
        parts.push(rest);
        return parts.join(' ');
      })
      .join(' ');
  return { w, wrapN, hyph };
}
