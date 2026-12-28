import { dot, line, smoke } from '../../pen/marks.js';
import { INK, PAPER, WARM, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { faded, stuffOf } from '../kit.js';
import type { DrawThing } from '../look.js';
import { drawBeam, HALF, parallelMotion, PISTON_ROD, PIVOT, pump } from './beam.js';
import { bar, flywheel, leverAngle, pin, polar } from './linkage.js';
import { CYLINDER, cylinder, frame, governor, WHEEL } from './steam-engine-parts.js';

const CRANK = 22;
/** The connecting rod is as long as it must be for the beam to lie level in the middle of its swing. */
const ROD = Math.hypot(PIVOT[0] + HALF - WHEEL[0], PIVOT[1] - WHEEL[1]);

/** A beam engine of the age of steam: still, or working, with every part driven from the one before it. */
export const steamEngine: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const working = look.is('working');
  if (look.thread) pen.glow(0, -110, 190, YELLOW_RGB, 0.32);
  // The crank goes round, and from where its pin is every other part follows. At rest it stands up and to the right.
  const turn = -0.62 + look.time * 2.1 * working;
  const crank = polar(WHEEL, turn, CRANK);
  const angle = leverAngle(PIVOT, HALF, crank, ROD);
  const next = leverAngle(PIVOT, HALF, polar(WHEEL, turn + 0.05, CRANK), ROD);
  frame(pen, stuff);
  pump(pen, angle, stuff);
  flywheel(pen, WHEEL, 47, turn, 6, stuff);
  governor(pen, turn, working, stuff);
  drawBeam(pen, angle, stuff);
  // The piston rod is rigid: the piston is always the same way below the crosshead.
  const head = parallelMotion(pen, angle, CYLINDER, stuff);
  const piston = head + PISTON_ROD;
  line(
    pen,
    [
      [CYLINDER, head],
      [CYLINDER, -112],
    ],
    INK,
    6,
  );
  line(
    pen,
    [
      [CYLINDER - 1.4, head + 3],
      [CYLINDER - 1.4, -114],
    ],
    PAPER,
    0.9,
  );
  // The left end of the beam rises when the right end falls.
  cylinder(pen, piston, next > angle, look, stuff);
  // The connecting rod and the crank, in front of the wheel.
  const end = polar(PIVOT, angle, HALF);
  bar(pen, end, crank, 5.4, stuff);
  bar(pen, WHEEL, crank, 8, stuff);
  pin(pen, end, 4.4, stuff);
  dot(pen, ...crank, 1.4, stuff.cut);
  faded(pen, working, () => {
    smoke(
      pen,
      { x: CYLINDER - 45, y: -48, puffs: 5, size: 5, rise: 26, wind: -5, seed: 3, speed: 0.7 },
      look.time,
      WARM[0],
      0.95,
    );
    smoke(
      pen,
      { x: CYLINDER + 9, y: -122, puffs: 4, size: 3, rise: 30, wind: 10, seed: 8, speed: 0.55 },
      look.time,
      WARM[0],
      0.9,
    );
  });
  sweeps(pen, stuff.cut, [[[-16, -12], [0, -14], [16, -12], 0.6]]);
};
