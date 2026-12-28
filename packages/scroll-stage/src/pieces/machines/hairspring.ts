import { line, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { DrawPiece } from '../look.js';
import { edged, RIM } from '../rim.js';
import { circle, pierced, wire } from './metal.js';

/** A flat spiral spring of a watch: the collet in the middle, the stud that holds its outer end. Wound tight, it draws in. */
export const drawHairspring: DrawPiece = (pen, { width, thread, seed, is }) => {
  const radius = width / 2 - RIM - 1;
  const tight = is('tight');
  const collet = Math.max(1.6, radius * 0.13);
  const turns = mix(4, 6.5, tight);
  const reach = radius * mix(0.93, 0.6, tight);
  const thick = Math.max(0.9, Math.min(2.6, radius * 0.045));
  const steps = Math.ceil(turns * 36);
  // The outer end always comes out at the right, where the stud is.
  const spiral = Array.from({ length: steps + 1 }, (_, step): Spot => {
    const share = step / steps;
    const angle = -turns * TAU * (1 - share);
    const out = mix(collet, reach, share);
    return [Math.cos(angle) * out, Math.sin(angle) * out];
  });
  wire(pen, [...spiral, [radius * 0.94, 0]], thick, thread);
  pierced(pen, circle(0, 0, collet * 1.15), [circle(0, 0, collet * 0.5)], thread);
  const stud = Math.max(1.6, radius * 0.1);
  edged(
    pen,
    [
      [radius - stud, -stud],
      [radius + 1, -stud],
      [radius + 1, stud],
      [radius - stud, stud],
    ],
    thread,
    seed,
  );
  if (radius > 20)
    line(
      pen,
      [
        [radius - stud * 0.5, -stud * 0.5],
        [radius - stud * 0.5, stud * 0.5],
      ],
      thread ? '#14120D' : '#CFC2A4',
      1,
    );
};
