import type { Box, Label, Pen } from '../types';

/**
 * Layout helpers the kinds share (the prototype's `KLAY`): measured boxes instead of fixed baselines, so any lettering
 * lays out.
 */

/** Whether two boxes touch or overlap, with `pad` of air counted as touching. */
export const boxHit = (a: Box, b: Box, pad = 1): boolean =>
  a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;

/**
 * The "sketch, not to scale" note under a plot. Tries, in order: the note at its usual place bottom left; one text line
 * lower (below the x-axis label, if the plate has room); and, when neither clears the label, no note on the plate: the
 * words go to the picture's caption instead. Returns `{ lab, caption }` (`lab` is null when the note moved to the caption).
 */
export function sketchNote(
  k: Pen,
  others: readonly (Label | Box)[],
  H: number,
  pic: { readonly caption?: string | undefined },
  o: {
    readonly text?: string;
    readonly x?: number;
    readonly y?: number;
    readonly top?: number;
    readonly anchor?: 'start' | 'middle' | 'end';
    readonly bad?: (b: Box) => boolean;
  } = {},
): { lab: Label | null; caption: string | null } {
  const text = o.text ?? 'sketch, not to scale';
  const x = o.x ?? 10;
  const y0 = o.y ?? H - 9;
  const anchor = o.anchor ?? 'start';
  const lab = k.text('labels', text, { x, y: y0, size: 14, anchor, tone: 'faint', halo: false });
  if (o.top !== undefined) {
    const b = lab.box();
    lab.move(x, y0 + (o.top - b.y), anchor); // box top at o.top
  }
  const boxOf = (l: Label | Box): Box => ('box' in l ? l.box() : l);
  const clear = (): boolean => {
    const b = lab.box();
    return (
      b.y >= 1 &&
      b.y + b.height <= H - 1 &&
      b.x >= 1 &&
      b.x + b.width <= 359 &&
      !others.some((l) => boxHit(b, boxOf(l), 1)) &&
      !(o.bad && o.bad(b))
    );
  };
  if (clear()) return { lab, caption: null };
  const b0 = lab.box();
  const asc = y0 - b0.y; // baseline offset inside the box
  const below = Math.max(
    ...others
      .map(boxOf)
      .filter((b) => boxHit(b0, b, 1))
      .map((b) => b.y + b.height),
  );
  if (Number.isFinite(below)) {
    lab.move(x, below + 1 + asc, anchor);
    if (clear()) return { lab, caption: null };
  }
  lab.el.remove();
  const cap = `${pic.caption ? `${pic.caption.replace(/\s*$/, '')} ` : ''}${text.charAt(0).toUpperCase() + text.slice(1)}.`;
  return { lab: null, caption: cap };
}
