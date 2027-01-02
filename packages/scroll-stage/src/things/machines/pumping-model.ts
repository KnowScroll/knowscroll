/** The pumping engine made small for a lecture table: a wooden base and frame, and all its parts. */
import { cuts, smoke } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { faded, piece, stuffOf } from '../kit.js';
import type { Look } from '../look.js';
import { drawPumping } from './pumping-engine.js';

/** How small the engine is made: 300 wide becomes 84. */
const SMALL = 0.28;

export function drawPumpingModel(pen: Pen, look: Look): void {
  const stuff = stuffOf(look);
  const broken = look.is('broken');
  piece(
    pen,
    [
      [-44, -9],
      [44, -9],
      [45, 0],
      [-45, 0],
    ],
    stuff,
    0.3,
  );
  cuts(pen, stuff.cut, [
    [-38, -6, 34, 0.6],
    [4, -3.4, 36, 0.55],
  ]);
  pen.save();
  pen.translate(-3, -9);
  pen.scale(SMALL);
  drawPumping(pen, { ...look, detail: look.detail * SMALL }, { working: look.is('working'), broken, house: 'timber' });
  pen.restore();
  faded(pen, broken, () => {
    smoke(
      pen,
      { x: -24, y: -26, puffs: 5, size: 3.4, rise: 30, wind: 12, seed: 2, speed: 0.8 },
      look.time,
      WARM[1],
      0.95,
    );
  });
}
