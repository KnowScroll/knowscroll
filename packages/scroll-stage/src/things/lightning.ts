import { line, type Spot } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import { drawCloud } from './cloud.js';
import type { DrawThing } from './look.js';

/** A fork of the bolt: its path, and how broad it is where it starts. */
interface Fork {
  readonly path: readonly [Spot, Spot, ...Spot[]];
  readonly broad: number;
}

const TRUNK: Fork = {
  path: [
    [12, -178],
    [2, -156],
    [-13, -134],
    [7, -127],
    [1, -108],
    [-19, -81],
    [2, -77],
    [-4, -58],
    [-18, -37],
    [1, -34],
    [-3, -18],
    [-9, 0],
  ],
  broad: 12,
};
const BRANCHES: readonly Fork[] = [
  {
    path: [
      [-9, -131],
      [-24, -122],
      [-30, -108],
      [-24, -105],
      [-35, -92],
      [-43, -70],
    ],
    broad: 5,
  },
  {
    path: [
      [3, -124],
      [20, -116],
      [27, -102],
      [21, -98],
      [39, -78],
      [33, -73],
      [42, -46],
    ],
    broad: 5.5,
  },
  {
    path: [
      [-15, -80],
      [-28, -66],
      [-25, -57],
      [-34, -49],
      [-33, -26],
    ],
    broad: 4,
  },
  {
    path: [
      [0, -77],
      [16, -62],
      [12, -55],
      [23, -36],
    ],
    broad: 3.4,
  },
];

/** A jagged stroke that thins to a point. */
function fork(pen: Pen, { path, broad }: Fork, colour: string, edge: number): void {
  const half = (index: number): number => (broad / 2) * (1 - index / (path.length - 1)) ** 0.8;
  pen.beginPath();
  path.forEach(([x, y], index) => {
    if (index === 0) pen.moveTo(x - half(index), y);
    else pen.lineTo(x - half(index), y - half(index) * 0.35);
  });
  for (let index = path.length - 2; index >= 0; index -= 1) {
    const [x, y] = path[index] ?? path[0];
    pen.lineTo(x + half(index), y + half(index) * 0.35);
  }
  pen.closePath();
  if (edge > 0) pen.stroke(INK, edge);
  pen.fill(colour);
}

/** A forked bolt out of a black cloud. */
export const lightning: DrawThing = (pen, look) => {
  const { time, thread, seed } = look;
  // It stutters as a real stroke does; with time at rest it burns full.
  const beat = chance(Math.floor(time * 11) + seed);
  const force = time === 0 ? 1 : beat > 0.82 ? 0.66 : 1;
  const colour = thread ? YELLOW : CREAM;
  const light = thread ? YELLOW_RGB : EMBER_RGB;
  pen.glow(-2, -100, 110, light, (thread ? 0.5 : 0.34) * force);
  pen.glow(-8, -6, 34, light, 0.8 * force);
  pen.save();
  pen.fade(0.3 + force * 0.7);
  for (const branch of BRANCHES) fork(pen, branch, colour, 3.2);
  fork(pen, TRUNK, colour, 3.6);
  // The white heart of the stroke.
  line(pen, TRUNK.path.slice(0, 9), PAPER, 1.6);
  // Short rays where it lands.
  for (let ray = 0; ray < 7; ray += 1) {
    const angle = Math.PI + 0.2 + ray * 0.45;
    const reach = 11 + chance(ray + Math.floor(time * 11)) * 8;
    const from: Spot = [-9 + Math.cos(angle) * 6, Math.sin(angle) * 6];
    const to: Spot = [-9 + Math.cos(angle) * reach, Math.sin(angle) * reach];
    line(pen, [from, to], INK, 2.8);
    line(pen, [from, to], colour, 1.1);
  }
  pen.restore();
  pen.save();
  pen.translate(6, -169);
  pen.scale(0.56, 0.5);
  drawCloud(pen, 1, look.detail * 0.56);
  pen.restore();
};
