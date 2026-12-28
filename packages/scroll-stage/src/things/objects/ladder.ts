import { cuts, dot, line, shape } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { DrawThing } from '../look.js';

/** Two stiles that close in toward the top, and ten rungs let through them. */
function drawLadder(pen: Pen, { ink, cut }: Tones): void {
  for (let rung = 0; rung < 10; rung += 1) {
    const y = -12 - rung * 14;
    const half = 16 - rung * 0.6;
    shape(
      pen,
      [
        [-half, y - 1.8],
        [half, y - 1.8],
        [half, y + 1.8],
        [-half, y + 1.8],
      ],
      ink,
      0.3,
    );
    cuts(pen, cut, [[-half * 0.55, y - 0.6, half, 0.35]]);
  }
  for (const side of [-1, 1]) {
    shape(
      pen,
      [
        [side * 19.4, 0],
        [side * 12.4, -150],
        [side * 8.6, -150],
        [side * 14.6, 0],
      ],
      ink,
      0.25,
    );
    cuts(pen, cut, [
      [side * 16.6, -6, 40, 0.45, -Math.PI / 2 - side * 0.045],
      [side * 13.6, -66, 34, 0.4, -Math.PI / 2 - side * 0.045],
      [side * 11.4, -114, 28, 0.35, -Math.PI / 2 - side * 0.045],
    ]);
    for (let rung = 0; rung < 10; rung += 1) dot(pen, side * (16.4 - rung * 0.6), -12 - rung * 14, 1, cut);
  }
}

/** Standing upright, or lying along the ground where it came down. */
export const ladder: DrawThing = (pen, look) => {
  const fallen = ramp(0, 1, look.is('fallen'));
  // It goes over sideways about its foot, faster and faster, and ends flat, centred on its place. Lying, it is
  // as long as it was tall: far wider than its place.
  const gone = fallen * fallen;
  pen.save();
  pen.translate(-gone * 75, -gone * 8);
  pen.rotate(gone * (Math.PI / 2));
  pen.scale(1 - gone * 0.45, 1);
  drawLadder(pen, look.tones);
  pen.restore();
  if (fallen > 0.9) {
    for (const [x, y] of [
      [-58, -20],
      [8, -19],
      [66, -18],
    ] as const)
      line(
        pen,
        [
          [x, y],
          [x + 3, y - 7],
        ],
        look.tones.ink,
        1.2,
      );
  }
};
