import { PIECES, type PieceName } from '@knowscroll/scroll-model/stage';
import { PIECE_ART } from '../src/pieces/index.js';
import type { Cell } from './cells.js';

const SHEETS = ['#E6D9B8', '#8FA3A8', '#D9A48C', '#212B39'] as const;
const MARGIN = 14;
/** The boxes a piece without a shape of its own has to look right in. */
const BOXES = [
  [130, 90],
  [240, 40],
  [40, 170],
  [250, 140],
] as const;

function boxesOf(name: PieceName): readonly (readonly [number, number])[] {
  const { ratio } = PIECES[name];
  if (ratio === undefined) return BOXES;
  const height = ratio > 1 ? 130 / ratio : 130;
  return [
    [height * ratio, height],
    [height * ratio * 0.4, height * 0.4],
  ];
}

/** A piece in each state on the next of the four sheets, half way between the first two states, as the thread, and in its other shapes. */
export function pieceCells(name: PieceName, time: number): readonly Cell[] {
  const { states } = PIECES[name];
  const boxes = boxesOf(name);
  const [first, second] = states;
  const [box = [100, 100] as const, ...others] = boxes;
  const views = [
    ...states.map((state) => ({ name: state, box, thread: false, is: (each: string) => (each === state ? 1 : 0) })),
    ...(second === undefined
      ? []
      : [
          {
            name: `${first}>${second}`,
            box,
            thread: false,
            is: (each: string) => (each === first || each === second ? 0.5 : 0),
          },
        ]),
    { name: 'thread', box, thread: true, is: (each: string) => (each === first ? 1 : 0) },
    ...others.map((each) => ({
      name: each.map(Math.round).join('x'),
      box: each,
      thread: false,
      is: (one: string) => (one === first ? 1 : 0),
    })),
  ];
  return views.map((view, index) => ({
    name: `${name} ${view.name}`,
    width: view.box[0] + MARGIN * 2,
    height: view.box[1] + MARGIN * 2,
    draw: (pen) => {
      const [width, height] = view.box;
      pen.beginPath();
      pen.rect(0, -height - MARGIN * 2, width + MARGIN * 2, height + MARGIN * 2);
      pen.fill(SHEETS[index % SHEETS.length] ?? SHEETS[0]);
      pen.beginPath();
      pen.rect(MARGIN, -height - MARGIN, width, height);
      pen.stroke('rgba(200,60,40,.5)', 0.5, [3, 3]);
      pen.save();
      pen.translate(MARGIN + width / 2, -MARGIN - height / 2);
      PIECE_ART[name]?.(pen, { width, height, time, is: view.is, thread: view.thread, seed: 7 + index });
      pen.restore();
    },
  }));
}
