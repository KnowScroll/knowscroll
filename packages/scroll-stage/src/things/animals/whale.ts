import { blob, curve, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, WATER } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { segment } from '../segment.js';

/** The blunt great head to the right, the long back falling away to a narrow tail. */
const BODY: readonly Spot[] = [
  [-62, -28],
  [-40, -34],
  [-10, -45],
  [28, -52],
  [62, -50],
  [86, -40],
  [94, -24],
  [88, -10],
  [68, -3],
  [34, -2],
  [0, -7],
  [-34, -17],
  [-62, -21],
];

/** Flukes seen edgeways, beating up and down. */
function tail(pen: Pen, beat: number, { tones }: Look): void {
  pen.save();
  pen.translate(-60, -24.6);
  pen.rotate(beat * 0.2);
  blob(
    pen,
    [
      [4, -4],
      [-12, -5],
      [-22, -17],
      [-34, -22],
      [-29, -9],
      [-22, -1],
      [-30, 8],
      [-33, 21],
      [-20, 14],
      [-11, 4],
      [4, 4],
    ],
    tones.ink,
  );
  cuts(pen, tones.cut, [
    [-30, -18, 18, 0.8, 0.75],
    [-30, 16, 17, 0.8, -0.75],
  ]);
  pen.restore();
}

/** Its breath, thrown up in a tree of spray. */
function spout(pen: Pen, { time, tones, seed }: Look): void {
  const rise = 0.82 + Math.sin(time * 1.5 + seed) * 0.18;
  for (const way of [-1, 1] as const) {
    const end: Spot = [58 + way * 15, -52 - 17 * rise];
    pen.beginPath();
    pen.moveTo(58, -50);
    pen.bezierCurveTo(58 + way * 1, -68 * rise - 6, 58 + way * 8, -76 * rise - 2, ...end);
    pen.stroke(tones.ink, 4.4);
    pen.stroke(PAPER, 2.2);
    for (let drop = 0; drop < 5; drop += 1) {
      const fall = (((time * 0.8 + chance(drop + way * 7)) % 1) + 1) % 1;
      const x = end[0] + way * (fall * 9 + chance(drop) * 4);
      const y = end[1] + fall * 16 - 2;
      dot(pen, x, y, 2 - fall, tones.ink);
      dot(pen, x, y, 1.1 - fall * 0.6, PAPER);
    }
  }
}

function throatAndEye(pen: Pen, look: Look): void {
  const { ink, cut, paper } = look.tones;
  // The pale throat, pleated in long grooves.
  blob(
    pen,
    [
      [88, -11],
      [68, -4],
      [36, -3],
      [6, -7.6],
      [30, -12],
      [58, -15],
      [80, -17],
    ],
    paper,
  );
  for (const lift of [0, 3.4, 6.8]) {
    curve(
      pen,
      [
        [80 - lift, -7.6 - lift * 0.8],
        [56, -5.6 - lift],
        [34, -5 - lift],
        [16 + lift * 2, -7.6 - lift * 0.5],
      ],
      false,
    );
    pen.stroke(ink, 0.8);
  }
  curve(
    pen,
    [
      [93.6, -22],
      [78, -18],
      [64, -17],
      [54, -20],
    ],
    false,
  );
  pen.stroke(cut, 1.4);
  dot(pen, 56, -25, 2.8, paper);
  dot(pen, 56.6, -25, 1.4, ink);
  pen.beginPath();
  pen.arc(56, -25, 4.8, 3.6, 5.6);
  pen.stroke(cut, 0.9);
}

function flipper(pen: Pen, look: Look): void {
  const { cut, mid } = look.tones;
  const beat = Math.sin(look.time * 1.9 + look.travelled * 0.05 + look.seed);
  // The long flipper.
  pen.save();
  pen.translate(38, -18);
  pen.rotate(beat * 0.12);
  blob(
    pen,
    [
      [7, -2],
      [-4, 6],
      [-16, 17],
      [-25, 19],
      [-18, 9],
      [-7, -4],
    ],
    mid,
  );
  pen.stroke(cut, 0.8);
  pen.restore();
}

function hide(pen: Pen, look: Look): void {
  const { cut } = look.tones;
  cuts(pen, cut, [
    [30, -47, 40, 1.3, 0.06],
    [-28, -34, 44, 1.2, -0.29],
    [-50, -21, 40, 0.9, 0.27],
    [68, -43, 20, 0.9, 0.42],
    [6, -40, 30, 0.7, -0.14],
    [-20, -26, 34, 0.6, -0.06],
  ]);
  for (let knob = 0; knob < 6; knob += 1)
    dot(pen, 70 + chance(knob) * 18, -42 + knob * 2.6 + chance(knob + 9) * 3, 0.9, cut);
}

function swimming(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const beat = Math.sin(look.time * 1.9 + look.travelled * 0.05 + look.seed);
  tail(pen, beat, look);
  blob(pen, BODY, ink);
  throatAndEye(pen, look);
  flipper(pen, look);
  hide(pen, look);
  spout(pen, look);
}

/** White water where it breaks the surface. */
function foam(pen: Pen, wide: number, time: number, { tones }: Look): void {
  for (let lump = 0; lump < 11; lump += 1) {
    const x = (lump / 10 - 0.5) * wide + Math.sin(time * 2 + lump) * 1.4;
    const size = 3 + chance(lump) * 4;
    pen.beginPath();
    pen.arc(x, 0, size, Math.PI, TAU);
    pen.closePath();
    pen.fill(PAPER);
    pen.stroke(tones.ink, 0.9);
  }
  segment(pen, [-wide * 0.66, 1], [wide * 0.66, 1], WATER, 2.4);
}

/** Going down: the great flukes stand up out of the sea, streaming water. */
function flukes(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  const lean = Math.sin(look.time * 1.1 + look.seed) * 0.04;
  pen.save();
  pen.rotate(lean);
  blob(
    pen,
    [
      [-17, 4],
      [-10, -18],
      [-6, -38],
      [-18, -49],
      [-34, -55],
      [-52, -71],
      [-28, -70],
      [-10, -64],
      [0, -57],
      [10, -64],
      [28, -70],
      [52, -71],
      [34, -55],
      [18, -49],
      [7, -38],
      [9, -18],
      [19, 4],
    ],
    ink,
  );
  cuts(pen, cut, [
    [-46, -68, 34, 1, 0.32],
    [46, -68, 34, 1, Math.PI - 0.32],
    [-5, -34, 34, 1, 1.66],
    [4, -30, 28, 0.8, 1.44],
    [-32, -58, 20, 0.7, 0.45],
    [32, -58, 20, 0.7, Math.PI - 0.45],
  ]);
  // Water runs off the trailing edge in strings.
  for (let drip = 0; drip < 8; drip += 1) {
    const x = -44 + drip * 12.6;
    const top = -52 - Math.abs(x) * 0.34;
    const fall = (((look.time * 1.1 + chance(drip)) % 1) + 1) % 1;
    const run: Spot[] = [
      [x, top + 6 + fall * 26],
      [x, top + 14 + fall * 34],
    ];
    line(pen, run, ink, 2.8);
    line(pen, run, PAPER, 1.3);
    dot(pen, x, top + 18 + fall * 36, 2, ink);
    dot(pen, x, top + 18 + fall * 36, 1.1, PAPER);
  }
  pen.restore();
}

/** A great whale: blowing at the surface, or sounding with its flukes in the air. */
export const whale: DrawThing = (pen, look) => {
  const diving = look.is('diving');
  pen.save();
  pen.beginPath();
  pen.rect(-110, -100, 220, 101);
  pen.clip();
  if (diving < 0.98) {
    pen.save();
    pen.translate(-diving * 30, diving * 82);
    pen.rotate(diving * 0.55);
    swimming(pen, look);
    pen.restore();
  }
  if (diving > 0.02) {
    pen.save();
    pen.translate(0, (1 - diving) * 80);
    flukes(pen, look);
    pen.restore();
  }
  pen.restore();
  if (diving > 0.02) {
    pen.save();
    pen.fade(diving);
    foam(pen, 74, look.time, look);
    pen.restore();
  }
};
