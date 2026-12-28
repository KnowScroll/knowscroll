import { curve, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { EMBER_RGB, FLESH, PAPER, RUST, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';

/** The great hemisphere from the side, the brow to the right. */
const CEREBRUM: readonly Spot[] = [
  [-52, -40],
  [-58, -56],
  [-50, -74],
  [-32, -87],
  [-8, -94],
  [18, -92],
  [40, -82],
  [54, -66],
  [57, -48],
  [48, -36],
  [32, -34],
  [28, -22],
  [10, -18],
  [-6, -26],
  [-22, -34],
  [-40, -32],
];
const CEREBELLUM: readonly Spot[] = [
  [-46, -32],
  [-32, -36],
  [-16, -30],
  [-10, -20],
  [-20, -10],
  [-36, -10],
  [-48, -20],
];

/** The winding furrows. */
const FURROWS: readonly (readonly Spot[])[] = [
  // The two deep clefts that part its lobes.
  [
    [30, -34],
    [12, -40],
    [-4, -48],
    [-18, -58],
    [-24, -70],
  ],
  [
    [0, -93],
    [2, -80],
    [-4, -72],
    [4, -62],
    [2, -52],
  ],
  [
    [-44, -70],
    [-34, -68],
    [-36, -58],
    [-26, -52],
    [-28, -42],
  ],
  [
    [-32, -84],
    [-26, -76],
    [-14, -80],
    [-14, -68],
    [-22, -62],
  ],
  [
    [-12, -90],
    [-10, -82],
    [-2, -84],
  ],
  [
    [14, -90],
    [12, -78],
    [22, -74],
    [16, -64],
    [24, -56],
    [18, -48],
  ],
  [
    [34, -83],
    [30, -74],
    [40, -68],
    [32, -60],
    [40, -52],
    [50, -56],
  ],
  [
    [52, -68],
    [44, -70],
    [44, -62],
  ],
  [
    [56, -46],
    [42, -44],
    [38, -38],
    [30, -44],
    [20, -40],
  ],
  [
    [-54, -52],
    [-44, -54],
    [-40, -46],
    [-48, -40],
  ],
  [
    [26, -26],
    [12, -30],
    [6, -24],
    [-4, -34],
    [-16, -40],
    [-30, -38],
  ],
  [
    [-16, -54],
    [-6, -60],
    [-8, -66],
  ],
  [
    [10, -56],
    [14, -66],
    [8, -70],
    [10, -82],
  ],
  [
    [34, -46],
    [28, -56],
    [34, -68],
  ],
];

function folds(pen: Pen, ink: string): void {
  for (const furrow of FURROWS.slice(0, 2)) {
    curve(pen, furrow, false);
    pen.stroke(ink, 2.6);
  }
  for (const furrow of FURROWS.slice(2)) {
    curve(pen, furrow, false);
    pen.stroke(ink, 1.6);
    // A second, finer line beside each makes the fold round, as an engraver cuts it.
    curve(
      pen,
      furrow.map(([x, y]): Spot => [x + 2.2, y + 1.8]),
      false,
    );
    pen.stroke(RUST, 0.8);
  }
}

/** Where the flashes of thought break out, and the paths between them. */
const SITES: readonly Spot[] = [
  [-30, -66],
  [-8, -78],
  [20, -84],
  [42, -64],
  [22, -52],
  [-4, -40],
  [-40, -48],
  [4, -68],
];

function thought(pen: Pen, amount: number, { time, thread, tones }: Look): void {
  if (amount < 0.02) return;
  const colour = thread ? YELLOW : PAPER;
  pen.save();
  pen.fade(amount);
  for (let path = 0; path < SITES.length; path += 1) {
    const [from, to] = [SITES[path], SITES[(path + 3) % SITES.length]];
    if (!from || !to) continue;
    const age = (((time * 0.9 + chance(path)) % 1) + 1) % 1;
    line(pen, [from, to], colour, 0.9, [2, 3]);
    dot(pen, from[0] + (to[0] - from[0]) * age, from[1] + (to[1] - from[1]) * age, 1.8, colour);
  }
  SITES.forEach(([x, y], site) => {
    const flash = 0.45 + 0.55 * Math.max(0, Math.sin(time * 5 + site * 2.3));
    pen.glow(x, y, 16, thread ? YELLOW_RGB : EMBER_RGB, flash);
    pen.beginPath();
    for (let ray = 0; ray <= 16; ray += 1) {
      const angle = (ray / 16) * TAU;
      const reach = ray % 2 === 0 ? 4 + flash * 4 : 1.6;
      const [px, py] = [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
      if (ray === 0) pen.moveTo(px, py);
      else pen.lineTo(px, py);
    }
    pen.stroke(tones.ink, 1.4);
    pen.fill(colour);
  });
  // Waves coming off the crown.
  for (let wave = 0; wave < 3; wave += 1) {
    pen.beginPath();
    pen.arc(0, -52, 52 + wave * 7 + Math.sin(time * 3 + wave) * 1.5, -2.2 - wave * 0.04, -0.9 + wave * 0.04);
    pen.stroke(tones.ink, 1.4 - wave * 0.35, [7, 4]);
  }
  pen.restore();
}

/** A brain from the side, at rest or alive with thought. */
export const brain: DrawThing = (pen, look) => {
  const { ink, paper } = look.tones;
  const active = look.is('active');
  if (look.thread) pen.glow(0, -54, 76, YELLOW_RGB, 0.6);
  // The stem, going down.
  curve(pen, [
    [-8, -30],
    [6, -26],
    [4, -12],
    [2, -1],
    [-9, -1],
    [-10, -16],
    [-14, -26],
  ]);
  pen.stroke(ink, 2);
  pen.fill(FLESH);
  for (let ring = 0; ring < 4; ring += 1)
    line(
      pen,
      [
        [-9, -18 + ring * 4.6],
        [3, -16 + ring * 4.4],
      ],
      ink,
      0.7,
    );
  curve(pen, CEREBELLUM);
  pen.stroke(ink, 2.2);
  pen.fill(FLESH);
  for (let leaf = 0; leaf < 6; leaf += 1) {
    pen.beginPath();
    pen.moveTo(-45 + leaf, -29 + leaf * 3.4);
    pen.quadraticCurveTo(-30, -26 + leaf * 4.2, -13 - leaf * 1.4, -23 + leaf * 2.4);
    pen.stroke(ink, 0.9);
  }
  curve(pen, CEREBRUM);
  pen.stroke(ink, 2.8);
  pen.fill(FLESH);
  folds(pen, ink);
  cuts(pen, paper, [
    [-44, -74, 24, 1.3, -0.75],
    [-14, -90, 22, 1.2, -0.12],
    [30, -84, 16, 1.1, 0.55],
    [-54, -56, 14, 1, -1.3],
  ]);
  thought(pen, active, look);
};
