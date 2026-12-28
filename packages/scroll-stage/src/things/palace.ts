import { fitLetters } from '@knowscroll/scroll-model/stage';
import { box, sign } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, type Pane, windows } from './building/lamps.js';
import { flag } from './building/masonry.js';
import { courthouse, parliament, royal } from './building/palaces.js';
import type { DrawThing, Look } from './look.js';

interface Great {
  readonly walls: (pen: Pen, tones: Tones) => void;
  readonly panes: readonly Pane[];
  /** Where the flag's pole stands, and where its name is carved: the middle of the band and how much room it has. */
  readonly pole: number;
  readonly name: { readonly y: number; readonly width: number };
}

/** A row of tall windows, `count` of them from `from`, `gap` apart. */
const rank = (from: number, count: number, gap: number, y: number, head?: 'round'): Pane[] =>
  Array.from({ length: count }, (_, index) => ({
    x: from + index * gap,
    y,
    width: 7,
    height: head === undefined ? 15 : 18,
    ...(head === undefined ? {} : { head }),
  }));

const KINDS: Readonly<Record<'palace' | 'parliament' | 'courthouse', Great>> = {
  palace: {
    walls: royal,
    panes: [
      ...[-92, 44].flatMap((x) => [...rank(x, 4, 13.6, -56), ...rank(x, 4, 13.6, -28, 'round')]),
      ...[-119, 105].flatMap((x) => [{ x, y: -68, width: 14, height: 18 }, ...rank(x + 3.5, 1, 0, -34, 'round')]),
      ...rank(-27.5, 3, 24, -82, 'round'),
      ...[-27.5, 20.5].flatMap((x) => rank(x, 1, 0, -30, 'round')),
    ],
    pole: -112,
    name: { y: -55, width: 60 },
  },
  parliament: {
    walls: parliament,
    panes: [
      ...[-117, 56].flatMap((x) => [...rank(x, 5, 13.4, -48, 'round'), ...rank(x, 5, 13.4, -22)]),
      ...rank(-42, 2, 14, -46, 'round'),
      ...rank(21, 2, 14, -46, 'round'),
      ...rank(-20, 3, 16.5, -84, 'round'),
    ],
    pole: -132,
    name: { y: -55, width: 86 },
  },
  courthouse: {
    walls: courthouse,
    panes: [
      ...[-106, 74].flatMap((x) => [...rank(x, 3, 12.6, -48), ...rank(x, 3, 12.6, -24)]),
      ...[-44, -24, 17, 37].map((x): Pane => ({ x, y: -60, width: 7, height: 30, head: 'round' })),
    ],
    pole: -116,
    name: { y: -80.5, width: 112 },
  },
};

const kindOf = (look: Look): keyof typeof KINDS =>
  look.look === 'parliament' || look.look === 'courthouse' ? look.look : 'palace';

export const palace: DrawThing = (pen, look) => {
  const { tones, sign: words } = look;
  const kind = kindOf(look);
  const { walls, panes, pole, name } = KINDS[kind];
  const area = { left: -130, top: -150, width: 260, height: 154 };
  halo(pen, look, { x: 0, y: -54, radius: 150 });
  flag(pen, { x: 0, foot: pole, top: -149, length: 24 }, look);
  pen.sprite(`${kind} ${tones.ink}`, area, look.detail, (sheet) => walls(sheet, tones));
  windows(pen, look, { name: kind, area, panes });
  if (words === '') return;
  box(pen, -name.width / 2 - 3, name.y - 6, name.width + 6, 12, tones.paper, 0.2);
  sign(pen, words, 0, name.y + 3.6, fitLetters(words, name.width, 10.4), tones.ink);
};
