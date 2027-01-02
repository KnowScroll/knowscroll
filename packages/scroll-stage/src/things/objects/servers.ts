import { cuts, dot, line } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { cord, faded, piece, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

/** One cabinet from `x`, 40 wide: a stack of machines, each with its vents, its handles and its two small lamps. */
function rack(pen: Pen, x: number, stuff: Stuff, look: Look, seed: number): void {
  const { cut } = stuff;
  const running = look.is('running');
  piece(
    pen,
    [
      [x, -122],
      [x + 40, -122],
      [x + 40, -4],
      [x, -4],
    ],
    stuff,
    0.2,
  );
  for (const foot of [x + 3, x + 33])
    piece(
      pen,
      [
        [foot, -4],
        [foot + 4, -4],
        [foot + 4, 0],
        [foot, 0],
      ],
      stuff,
      0.1,
    );
  for (let unit = 0; unit < 9; unit += 1) {
    const y = -118 + unit * 12.6;
    line(
      pen,
      [
        [x + 3, y + 11],
        [x + 37, y + 11],
      ],
      cut,
      0.8,
    );
    line(
      pen,
      [
        [x + 5, y + 3],
        [x + 5, y + 8],
      ],
      cut,
      1.4,
    );
    line(
      pen,
      [
        [x + 35, y + 3],
        [x + 35, y + 8],
      ],
      cut,
      1.4,
    );
    // Vents, or a row of drive bays.
    if (chance(seed + unit) < 0.6)
      for (let vent = 0; vent < 6; vent += 1)
        line(
          pen,
          [
            [x + 9 + vent * 2.4, y + 3],
            [x + 9 + vent * 2.4, y + 8],
          ],
          cut,
          0.7,
        );
    else
      for (let bay = 0; bay < 3; bay += 1)
        line(
          pen,
          [
            [x + 9 + bay * 5.4, y + 5.6],
            [x + 13 + bay * 5.4, y + 5.6],
          ],
          cut,
          3,
        );
    // How hard each machine is working, as a bar of light that grows and shrinks.
    const load =
      0.35 + 0.65 * Math.abs(Math.sin(look.time * (0.7 + chance(seed + unit + 3)) + chance(seed + unit + 9) * 6));
    faded(pen, running, () => {
      line(
        pen,
        [
          [x + 8, y + 5.6],
          [x + 8 + 15 * load, y + 5.6],
        ],
        look.thread ? INK : PAPER,
        3.4,
      );
    });
    for (let lamp = 0; lamp < 2; lamp += 1) {
      const lx = x + 27 + lamp * 4.2;
      dot(pen, lx, y + 5.4, 1.3, stuff.thread ? INK : WARM[2]);
      // Each lamp blinks to its own time.
      const blink = Math.sin(look.time * (3 + chance(seed + unit * 2 + lamp) * 6) + chance(unit + lamp * 7 + seed) * 9);
      faded(pen, running * (lamp === 0 || blink > -0.2 ? 1 : 0.15), () => {
        pen.glow(lx, y + 5.4, 5, look.thread ? YELLOW_RGB : [235, 216, 172], 0.8);
        dot(pen, lx, y + 5.4, 1.5, look.thread ? YELLOW : PAPER);
      });
    }
  }
}

/** Racks of computers in a row, with their cables looped along the top: running, or dark. */
export const servers: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const running = look.is('running');
  // Running, the whole row gives off light.
  faded(pen, running, () => pen.glow(0, -64, 112, look.thread ? YELLOW_RGB : [235, 216, 172], 0.7));
  for (const [index, x] of [-68, -20, 28].entries()) rack(pen, x, stuff, look, index * 31);
  // The cable tray and the bundles hanging from it.
  line(
    pen,
    [
      [-74, -129],
      [74, -129],
    ],
    INK,
    2.4,
  );
  for (const x of [-60, -30, 0, 30, 60])
    line(
      pen,
      [
        [x, -129],
        [x, -122],
      ],
      INK,
      1,
    );
  for (const [from, to, sag] of [
    [-64, -18, 6],
    [-46, 4, 9],
    [-6, 40, 5],
    [16, 66, 8],
  ] as const)
    cord(
      pen,
      [
        [from, -122],
        [(from * 2 + to) / 3, -129 - sag * 0.2],
        [to, -122],
      ],
      INK,
      1.6,
    );
  cuts(pen, PAPER, [
    [-66, -120.6, 30, 0.5],
    [32, -120.8, 28, 0.5],
  ]);
  // Dark, one pale warning lamp still pulses, so that they read as switched off and not as cupboards.
  faded(pen, 1 - running, () => {
    dot(pen, -36, -7.6, 1.5, PAPER);
    pen.glow(-36, -7.6, 6, [235, 216, 172], 0.4 * (0.6 + 0.4 * Math.sin(look.time * 2)));
  });
};
