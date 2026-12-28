import { box, bricks, cuts, dot, line, shape, type Gouge } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

const DECK = -52;

/**
 * One span of iron from x 0 to `length`: the deck, a bowed girder over it and the braces between. `from` and `to` are the shares of
 * the whole bow that this piece holds, so that half a span can hang on its own.
 */
function span(pen: Pen, length: number, { from, to }: { from: number; to: number }, tones: Tones): void {
  const { ink, cut } = tones;
  const bow = (share: number): number => DECK - 8 - Math.sin(share * Math.PI) * 42;
  // Braces stand about as far apart on a whole span as on half of one.
  const panels = Math.max(3, Math.round(length / 19));
  const spots = Array.from({ length: panels + 1 }, (_, step) => {
    const share = from + ((to - from) * step) / panels;
    return { x: (length * step) / panels, share };
  });
  pen.beginPath();
  spots.forEach(({ x, share }, step) => (step === 0 ? pen.moveTo(x, bow(share)) : pen.lineTo(x, bow(share))));
  pen.stroke(ink, 4.6);
  spots.forEach(({ x, share }, step) => {
    line(
      pen,
      [
        [x, DECK],
        [x, bow(share)],
      ],
      ink,
      2.4,
    );
    const next = spots[step + 1];
    if (next === undefined) return;
    line(
      pen,
      [
        [x, DECK],
        [next.x, bow(next.share)],
      ],
      ink,
      1.4,
    );
    line(
      pen,
      [
        [x, bow(share)],
        [next.x, DECK],
      ],
      ink,
      1.4,
    );
    dot(pen, x, bow(share), 2.8, ink);
    dot(pen, x, bow(share), 0.9, cut);
  });
  box(pen, 0, DECK - 2, length, 10, ink, 0.2);
  const rivets: Gouge[] = [[1, DECK - 1, length - 2, 0.7]];
  for (let x = 4; x < length - 3; x += 9) rivets.push([x, DECK + 4.6, 3, 1]);
  cuts(pen, cut, rivets);
}

/** A stone pier under the joint of two spans. */
function pier(pen: Pen, x: number, width: number, tones: Tones): void {
  shape(
    pen,
    [
      [x - width / 2 - 4, 2],
      [x - width / 2, DECK + 8],
      [x + width / 2, DECK + 8],
      [x + width / 2 + 4, 2],
    ],
    tones.ink,
    0.35,
    x,
  );
  box(pen, x - width / 2 - 3, DECK + 7, width + 6, 5, tones.ink, 0.2);
  cuts(pen, tones.cut, [[x - width / 2 - 2, DECK + 8, width + 4, 0.7]]);
  bricks(pen, { x: x - width / 2, y: DECK + 14, width, height: -DECK - 18 }, tones.mid, 8, x + 9);
}

/** The piers and the two outer spans, which stand whatever happens. */
export function ironSides(pen: Pen, tones: Tones): void {
  for (const x of [-180, 66]) {
    pen.save();
    pen.translate(x, 0);
    span(pen, 114, { from: 0, to: 1 }, tones);
    pen.restore();
  }
  pier(pen, -171, 18, tones);
  pier(pen, 171, 18, tones);
  pier(pen, -66, 20, tones);
  pier(pen, 66, 20, tones);
}

/** The middle span: whole, or snapped, each half hanging from its pier. */
export function ironMiddle(pen: Pen, broken: number, tones: Tones): void {
  const droop = broken ** 2 * 0.68;
  for (const side of [-1, 1] as const) {
    pen.save();
    pen.translate(side * 66, DECK);
    pen.scale(-side, 1);
    pen.rotate(droop);
    pen.translate(0, -DECK);
    span(pen, 66 - broken * 4, { from: 0, to: 0.5 }, tones);
    if (broken > 0.05) {
      // Torn iron at the break.
      line(
        pen,
        [
          [61, DECK - 1],
          [70, DECK - 6],
        ],
        tones.ink,
        2,
      );
      line(
        pen,
        [
          [61, DECK + 5],
          [68, DECK + 11],
        ],
        tones.ink,
        2.4,
      );
    }
    pen.restore();
  }
}
