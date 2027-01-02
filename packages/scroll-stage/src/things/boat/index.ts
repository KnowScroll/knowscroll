import { blob, cuts, gouge, limb, line, smoke } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, WARM } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';
import type { DrawThing, Look } from '../look.js';
import { barge } from './barge.js';
import { containerShip } from './container-ship.js';
import { galley } from './galley.js';
import { liner } from './liner.js';
import { manOfWar } from './man-of-war.js';
import { rowing } from './rowing.js';
import { sail } from './sail.js';
import type { Ship, Voyage } from './ship.js';
import { speedboat } from './speedboat.js';
import { squareSail } from './square-sail.js';
import { steamer } from './steamer.js';
import { steamship } from './steamship.js';
import { warship } from './warship.js';

const SHIPS: Readonly<Record<string, Ship>> = {
  rowing,
  sail,
  steamer,
  barge,
  galley,
  warship,
  speedboat,
  'man-of-war': manOfWar,
  'square-sail': squareSail,
  'container-ship': containerShip,
  steamship,
  liner,
};

/** The ragged edge where the hull parts, from over the mast to under the keel; `side` closes it round one half. */
function halfPath(pen: Pen, breakAt: number, side: 1 | -1): void {
  pen.beginPath();
  pen.moveTo(side * 200, -200);
  for (let step = 0; step <= 20; step += 1) {
    const y = -200 + step * 11;
    pen.lineTo(breakAt + (step % 2 === 0 ? -5 : 5) + (chance(step) - 0.5) * 4, y);
  }
  pen.lineTo(side * 200, 30);
  pen.closePath();
}

/** Ends of broken planks that stick out of the torn side. */
function splinters(pen: Pen, breakAt: number, side: 1 | -1, { tones }: Look): void {
  pen.beginPath();
  for (let plank = 0; plank < 4; plank += 1) {
    const y = -18 + plank * 5.4;
    const out = 5 + chance(plank * 2 + side + 3) * 9;
    pen.moveTo(breakAt + side * 7, y - 2.2);
    pen.lineTo(breakAt - side * out, y - 2 + (chance(plank + side) - 0.5) * 6);
    pen.lineTo(breakAt + side * 7, y + 2.2);
  }
  pen.fill(tones.ink);
  cuts(pen, tones.paper, [
    [breakAt + side * 7, -15, 6, 0.7, side === 1 ? 3.3 : -0.2],
    [breakAt + side * 6, -5, 5, 0.6, side === 1 ? 2.9 : 0.2],
  ]);
}

/** Planks and a cask that have come adrift. */
function flotsam(pen: Pen, amount: number, time: number, { tones }: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  const bob = (index: number): number => Math.sin(time * 1.5 + index * 2) * 1.2;
  for (const [x, long, tilt] of [
    [-84, 15, 0.14],
    [-12, 19, -0.2],
    [64, 14, 0.24],
  ] as const) {
    limb(pen, [x, -3 + bob(x)], [x + long, -3 + bob(x) + long * tilt], 3.6, 3, tones.ink);
    line(
      pen,
      [
        [x + 2, -3.4 + bob(x)],
        [x + long - 3, -3.4 + bob(x) + long * tilt],
      ],
      tones.cut,
      0.6,
    );
  }
  pen.translate(26, -5 + bob(5));
  pen.rotate(0.5);
  blob(
    pen,
    [
      [-7, -4],
      [0, -5.6],
      [7, -4],
      [7, 4],
      [0, 5.6],
      [-7, 4],
    ],
    tones.ink,
  );
  line(
    pen,
    [
      [-4, -4.6],
      [-4, 4.6],
    ],
    tones.cut,
    0.8,
  );
  line(
    pen,
    [
      [4, -4.6],
      [4, 4.6],
    ],
    tones.cut,
    0.8,
  );
  pen.restore();
}

/** The two halves drift apart and settle: the stern one way, the bow the other. */
function broken(pen: Pen, ship: Ship, voyage: Voyage): void {
  const { wreck } = voyage;
  for (const side of [-1, 1] as const) {
    pen.save();
    pen.translate(ship.breakAt + side * wreck * 11, wreck * 7);
    pen.rotate(-side * wreck * (side === 1 ? 0.3 : 0.2));
    pen.translate(-ship.breakAt, 0);
    if (wreck > 0.3) splinters(pen, ship.breakAt + side * 2, side, voyage.look);
    halfPath(pen, ship.breakAt, side);
    pen.clip();
    ship.draw(pen, voyage);
    pen.restore();
  }
}

/** White water where the sea takes her, and what has floated off. */
function foam(pen: Pen, amount: number, time: number): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  pen.beginPath();
  for (let index = 0; index < 22; index += 1) {
    const x = -72 + chance(index) * 140 + Math.sin(time * 1.7 + index) * 2;
    gouge(pen, x, -0.6 - chance(index + 9) * 2.6, 7 + chance(index + 3) * 15, 1.1);
  }
  for (let drop = 0; drop < 9; drop += 1) {
    const rise = (((time * 0.5 + chance(drop + 2)) % 1) + 1) % 1;
    const x = -50 + chance(drop + 20) * 100;
    pen.moveTo(x + 2, -2 - rise * 10);
    pen.arc(x, -2 - rise * 10, 1.9 * (1 - rise), 0, Math.PI * 2);
  }
  pen.fill(PAPER);
  pen.restore();
}

function fire(pen: Pen, ship: Ship, burning: number, look: Look): void {
  if (burning < 0.02) return;
  const main = ship.fires[0];
  const plume = { x: main.x, y: main.y - main.height * 0.8, puffs: 10, size: 6.5, rise: 46, wind: -46, seed: 5 };
  smoke(pen, plume, look.time, WARM[3], 0.85 * burning);
  for (const flame of ship.fires) {
    drawFlames(pen, { ...flame, width: flame.width, height: flame.height * burning }, look.time, look.thread);
  }
}

/** A boat: it rides, goes down stern first, burns, or lies broken in two. */
export const boat: DrawThing = (pen, look) => {
  const ship = SHIPS[look.look] ?? rowing;
  const sinking = look.is('sinking');
  const wreck = look.is('wrecked');
  const burning = look.is('burning');
  // Without travel she still shows a stroke with the blades in the water.
  const stroke = look.moving > 0 ? look.travelled * 0.09 : 2;
  const voyage: Voyage = { look, wreck, stroke };
  const ride = 1 - Math.min(1, sinking + wreck);
  pen.save();
  if (sinking + wreck > 0.001) {
    // Whatever goes under the water is not seen.
    pen.beginPath();
    pen.rect(-160, -200, 320, 200);
    pen.clip();
  }
  pen.translate(0, Math.sin(look.time * 1.3 + look.seed) * 0.8 * ride + sinking * 21);
  pen.rotate(Math.sin(look.time * 0.9 + look.seed) * 0.012 * ride - sinking * 0.38);
  if (wreck > 0.001) broken(pen, ship, voyage);
  else ship.draw(pen, voyage);
  fire(pen, ship, burning, look);
  pen.restore();
  if (sinking + wreck < 0.5) ship.air?.(pen, voyage);
  foam(pen, Math.min(1, sinking + wreck), look.time);
  flotsam(pen, wreck, look.time, look);
};
