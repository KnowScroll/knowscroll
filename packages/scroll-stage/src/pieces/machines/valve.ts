import { line, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged } from '../rim.js';
import { alongLonger, hatch, pin } from './metal.js';
import { WALL } from './tube.js';

const rect = (left: number, top: number, width: number, height: number): readonly Spot[] => [
  [left, top],
  [left + width, top],
  [left + width, top + height],
  [left, top + height],
];

/** A short piece of pipe cut open, and in it a flap that hangs from one wall against a seat on the other. */
export const drawValve: DrawPiece = (pen, look) => {
  const { thread, seed, is } = look;
  alongLonger(pen, look, (long, short) => {
    const wall = Math.min(WALL, short / 5);
    const [half, high] = [long / 2, short / 2];
    const bore = short - wall * 2;
    shape(pen, rect(-half, -high + wall, long, bore), 'rgba(242,232,208,.2)', 0);
    for (const top of [-high, high - wall]) {
      edged(pen, rect(-half, top, long, wall), thread, seed);
      hatch(pen, -half, top, long, wall, thread);
    }
    // A collar at each end, where the pipe would go on.
    const collar = Math.min(6, long * 0.08);
    for (const x of [-half, half - collar])
      for (const top of [-high, high - wall * 1.9]) edged(pen, rect(x, top, collar, wall * 1.9), thread, seed + 1);

    // The hinge stands so that the flap, swung open, still lies inside the pipe.
    const hinge = -Math.min(bore, long * 0.7) / 2;
    const thick = Math.min(8, Math.max(2.4, bore * 0.13));
    const reach = Math.min(bore, long / 2 - hinge - 3);
    // The seat it shuts against, on the side the flow comes from.
    edged(
      pen,
      [
        [hinge - thick * 2.2, high - wall],
        [hinge - thick * 0.6, high - wall - thick * 1.6],
        [hinge - thick * 0.6, high - wall],
      ],
      thread,
      seed + 2,
    );
    pen.save();
    pen.translate(hinge, -high + wall);
    pen.rotate(-is('open') * TAU * 0.21);
    edged(
      pen,
      [
        [-thick / 2, 0],
        [thick / 2, 0],
        [thick * 0.66, reach - 1],
        [-thick * 0.66, reach - 1],
      ],
      thread,
      seed + 3,
    );
    line(
      pen,
      [
        [-thick * 0.1, thick],
        [-thick * 0.1, reach - thick],
      ],
      cutColour(thread),
      0.9,
    );
    pen.restore();
    pin(pen, hinge, -high + wall, thick * 0.9, thread);
  });
};
