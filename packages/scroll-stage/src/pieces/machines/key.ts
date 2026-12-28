import { cuts, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { cutColour, edged, RIM } from '../rim.js';
import { circle, pierced } from './metal.js';

/** An old key lying on its side: the bow at the right, the shank, and the bit with its wards hanging down at the left. */
export const drawKey: DrawPiece = (pen, { width, height, thread, seed }) => {
  const [left, right] = [-width / 2 + RIM, width / 2 - RIM];
  const bow = Math.max(0.8, height / 2 - RIM);
  // The shank lies a little high, so that the bit has room below it.
  const axis = -height * 0.08;
  const shank = Math.max(1.2, height * 0.085);
  const hole = right - bow;
  edged(
    pen,
    [
      [left + shank, axis - shank],
      [hole - bow * 0.8, axis - shank],
      [hole - bow * 0.8, axis + shank],
      [left + shank, axis + shank],
      [left, axis],
    ],
    thread,
    seed,
  );
  const bit = width * 0.22;
  const drop = height / 2 - RIM - axis - shank;
  const at = (across: number, down: number): Spot => [
    left + shank * 1.5 + bit * across,
    axis + shank - 1 + drop * down,
  ];
  edged(
    pen,
    [
      at(0, 0),
      at(1, 0),
      at(1, 1),
      at(0.74, 1),
      at(0.74, 0.55),
      at(0.52, 0.55),
      at(0.52, 1),
      at(0.24, 1),
      at(0.24, 0.72),
      at(0, 0.72),
    ],
    thread,
    seed + 1,
  );
  // The bow is turned in three lobes.
  pierced(pen, circle(hole, 0, bow), [circle(hole + bow * 0.08, 0, bow * 0.48)], thread);
  for (const [x, wide] of [
    [hole - bow * 1.18, shank * 2.1],
    [hole - bow * 1.55, shank * 1.6],
  ] as const)
    edged(
      pen,
      [
        [x - shank * 0.6, axis - wide],
        [x + shank * 0.6, axis - wide],
        [x + shank * 0.6, axis + wide],
        [x - shank * 0.6, axis + wide],
      ],
      thread,
      seed + 2,
    );
  const ink = cutColour(thread);
  cuts(pen, ink, [
    [
      left + bit + shank * 3,
      axis - shank * 0.35,
      Math.max(0, hole - bow * 1.9 - left - bit - shank * 3),
      Math.min(1.3, shank * 0.35),
    ],
  ]);
  pen.beginPath();
  pen.arc(hole, 0, bow * 0.74, -2.6, -0.9);
  pen.stroke(ink, Math.min(1.8, bow * 0.09));
};
