import { blob, cuts, gouge, line, outline, shape, type Spot } from '../pen/marks.js';
import { mix, series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { PAPER } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

const SHORE: readonly Spot[] = [
  [-126, 1],
  [-112, -10],
  [-94, -11],
  [-72, -23],
  [-48, -36],
  [-18, -47],
  [10, -40],
  [34, -48],
  [54, -44],
  [70, -28],
  [88, -26],
  [94, -14],
  [112, -12],
  [126, 1],
];

/** One frond of a palm: a drooping rib with a fringe of leaflets on both sides. */
function frond(pen: Pen, [x, y]: Spot, angle: number, long: number, look: Look): void {
  const end: Spot = [x + Math.cos(angle) * long, y + Math.sin(angle) * long + long * 0.42];
  const bend: Spot = [x + Math.cos(angle) * long * 0.56, y + Math.sin(angle) * long * 0.56 - long * 0.2];
  const along = (share: number): Spot => [
    mix(mix(x, bend[0], share), mix(bend[0], end[0], share), share),
    mix(mix(y, bend[1], share), mix(bend[1], end[1], share), share),
  ];
  pen.beginPath();
  for (let index = 1; index <= 9; index += 1) {
    const share = index / 10;
    const [atX, atY] = along(share);
    const [nextX, nextY] = along(share + 0.08);
    const way = Math.atan2(nextY - atY, nextX - atX);
    const leaflet = long * 0.3 * (1 - share * 0.55);
    gouge(pen, atX, atY, leaflet, 1.9, way + 0.95);
    gouge(pen, atX, atY, leaflet, 1.9, way - 0.95);
  }
  pen.fill(look.tones.ink);
  pen.beginPath();
  pen.moveTo(x, y);
  pen.quadraticCurveTo(...bend, ...end);
  pen.stroke(look.tones.ink, 2.2);
  // A light along the rib, or the crown is lost against a night sky.
  pen.beginPath();
  pen.moveTo(x, y);
  pen.quadraticCurveTo(...bend, ...end);
  pen.stroke(look.tones.cut, 0.55);
}

/** A leaning palm with a ringed trunk and coconuts under its crown. */
function palm(pen: Pen, foot: Spot, top: Spot, look: Look, phase: number): void {
  const { ink, cut } = look.tones;
  const sway = Math.sin(look.time * 0.9 + phase) * 1.6;
  const crown: Spot = [top[0] + sway, top[1]];
  const bend: Spot = [mix(foot[0], crown[0], 0.2), mix(foot[1], crown[1], 0.66)];
  pen.beginPath();
  pen.moveTo(foot[0] - 4, foot[1]);
  pen.quadraticCurveTo(bend[0] - 3, bend[1], crown[0] - 1.8, crown[1]);
  pen.lineTo(crown[0] + 2, crown[1]);
  pen.quadraticCurveTo(bend[0] + 3, bend[1], foot[0] + 4, foot[1]);
  pen.closePath();
  pen.fill(ink);
  for (let ring = 1; ring < 7; ring += 1) {
    const share = ring / 7;
    const x = mix(mix(foot[0], bend[0], share), mix(bend[0], crown[0], share), share);
    const y = mix(mix(foot[1], bend[1], share), mix(bend[1], crown[1], share), share);
    cuts(pen, cut, [[x - 2.6, y, 5.2, 0.55, -0.16]]);
  }
  for (const angle of [-2.9, -2.35, -1.75, -1.15, -0.55, -0.05, 3.45]) {
    frond(pen, crown, angle + sway * 0.012, angle < -2 || angle > -1 ? 33 : 26, look);
  }
  for (const [dx, dy] of [
    [-3, 3],
    [2.6, 3.6],
    [0, 6],
  ] as const) {
    pen.beginPath();
    pen.arc(crown[0] + dx, crown[1] + dy, 2.7, 0, TAU);
    pen.fill(ink);
  }
}

function land(pen: Pen, look: Look): void {
  const { ink, cut, mid } = look.tones;
  outline(pen, SHORE, 1.2, 15);
  pen.fill(ink);
  // The lie of the hill, cut along its slopes.
  const next = series(9);
  pen.beginPath();
  for (let index = 0; index < 34; index += 1) {
    const x = -96 + next() * 176;
    const depth = next();
    const crest = -46 + Math.abs(x + 4) * 0.3;
    gouge(pen, x, mix(crest + 6, -8, depth), 9 + next() * 17, 0.9, (x < 0 ? -0.3 : 0.28) + (next() - 0.5) * 0.1);
  }
  pen.fill(mid);
  cuts(pen, cut, [
    [-68, -23, 30, 1.1, -0.52],
    [-30, -43, 24, 1, -0.3],
    [32, -46, 24, 1, 0.14],
  ]);
  // The beach, and grass along the ridge.
  shape(
    pen,
    [
      [-104, -5],
      [-60, -10],
      [-20, -8],
      [30, -11],
      [74, -7],
      [100, -3],
      [40, -2],
      [-40, -3],
    ],
    look.tones.paper,
    0.6,
    4,
  );
  pen.beginPath();
  for (let tuft = 0; tuft < 20; tuft += 1) {
    const x = -52 + next() * 108;
    const y = -44 + Math.abs(x + 4) * 0.22 + 3;
    for (const lean of [-0.5, 0, 0.5]) gouge(pen, x, y, 6 + next() * 4, 0.9, -Math.PI / 2 + lean);
  }
  pen.fill(ink);
}

/** A small island: a wooded hump, two palms, a pale beach and the surf round it. */
export const island: DrawThing = (pen, look) => {
  palm(pen, [-22, -40], [-48, -76], look, 0);
  palm(pen, [20, -40], [40, -68], look, 2);
  pen.sprite(`island land ${look.tones.ink}`, { left: -130, top: -58, width: 260, height: 64 }, look.detail, (sheet) =>
    land(sheet, look),
  );
  for (const [x, size] of [
    [-100, 7],
    [86, 9],
    [102, 5],
  ] as const) {
    blob(
      pen,
      [
        [x - size, 0],
        [x - size * 0.5, -size],
        [x + size * 0.5, -size * 0.8],
        [x + size, 0],
      ],
      look.tones.ink,
    );
    line(
      pen,
      [
        [x - size * 0.5, -size * 0.5],
        [x + size * 0.3, -size * 0.68],
      ],
      look.tones.cut,
      0.7,
    );
  }
  pen.beginPath();
  for (let surf = 0; surf < 16; surf += 1) {
    const x = -134 + surf * 17 + Math.sin(look.time * 1.6 + surf * 2) * 3;
    gouge(pen, x, -0.6 - (surf % 3) * 1.1, 13, 1.1, -0.02);
  }
  pen.fill(PAPER);
};
