import type { Label, Pen } from '../types';
import { sketchNote } from './layout';
import type { Placer } from './placer';

/** The words of one axis, and the width they may take on their one line. */
interface AxisWords {
  readonly text: string;
  readonly maxW: number;
}

/** Where the two axes of a two-way plate of height `H` run. */
export const plotBox = (H: number) => ({ PX0: 30, PX1: 346, PY0: 38, PY1: H - 50 });

/**
 * The frame of a two-way plate (`curve`, `scatter`): the two hand-inked arrows with their words and the note that it is a
 * sketch, each of them kept clear of the labels `pl` places later.
 */
export function drawAxes(
  k: Pen,
  pl: Placer,
  H: number,
  pic: { readonly caption?: string | undefined },
  y: AxisWords,
  x: AxisWords,
): ReturnType<typeof sketchNote> {
  const { PX0, PX1, PY0, PY1 } = plotBox(H);
  const pal = k.pal;
  // always ink, hand-drawn arrows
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
  const words = (at: { x: number; y: number }, anchor: 'start' | 'end', { text, maxW }: AxisWords): Label =>
    k.text('labels', text, { ...at, size: 16, anchor, tone: 'ink2', maxW, lines: 1 });
  const ylab = words({ x: 8, y: 22 + (k.ts - 1) * 15 }, 'start', y);
  const xlab = words({ x: PX1, y: PY1 + 22 }, 'end', x);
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
  return note;
}
