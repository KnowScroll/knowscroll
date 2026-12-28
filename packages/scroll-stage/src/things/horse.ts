import { blob, cuts, dot, gouge, limb, line, shape, type Spot } from '../pen/marks.js';
import { mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, type Tones } from '../pen/tones.js';
import type { DrawThing } from './look.js';

/** How the legs go. A trot draws a coach; a gallop carries a rider. */
export interface Gait {
  readonly kind: 'trot' | 'gallop';
  /** Where in the stride it is, in radians. */
  readonly phase: number;
  /** 0 it stands, 1 it goes. */
  readonly go: number;
  /** A small lift of the head while it waits. */
  readonly nod: number;
}

export type Tack = 'bare' | 'harness' | 'saddle';

interface Leg {
  readonly root: Spot;
  readonly phase: number;
  readonly front: boolean;
  readonly colour: string;
}

function drawHoof(pen: Pen, [x, y]: Spot, colour: string): void {
  shape(
    pen,
    [
      [x - 1.6, y - 2],
      [x + 1.7, y - 2],
      [x + 3.3, y + 1.7],
      [x - 2.1, y + 1.7],
    ],
    colour,
    0,
  );
}

/**
 * A fore leg bends back at the knee when it swings. A hind leg is another shape: down and back to the point of the hock, then
 * down and forward to the hoof.
 */
function drawLeg(pen: Pen, gait: Gait, { root, phase, front, colour }: Leg, sink: number): void {
  const [x, y] = root;
  const { go, kind } = gait;
  const reach = (kind === 'gallop' ? 0.74 : 0.5) * go + 0.05;
  const angle = Math.sin(phase) * reach;
  const flex = Math.max(0, Math.cos(phase)) * (kind === 'gallop' ? 1.35 : 1.1) * go;
  const upper = front ? angle + 0.02 : angle - 0.34;
  const lower = front ? angle - flex : angle + 0.14 - flex * 0.55;
  const long = 13 - Math.max(0, sink * 0.3);
  const knee: Spot = [x + Math.sin(upper) * 12.3, y + Math.cos(upper) * 12.3];
  const foot: Spot = [knee[0] + Math.sin(lower) * long, knee[1] + Math.cos(lower) * long];
  limb(pen, [x, y - 2], knee, front ? 7 : 9.8, front ? 4 : 4.3, colour);
  limb(pen, knee, foot, 3.6, 2.4, colour);
  dot(pen, knee[0], knee[1], front ? 2.15 : 2.35, colour);
  drawHoof(pen, foot, colour);
}

/** The tail hangs when it stands and streams when it runs; its end is frayed into hairs. */
function drawTail(pen: Pen, gait: Gait, ink: string, cut: string): void {
  const sway = Math.sin(gait.phase + 1) * 3 * (0.4 + gait.go * 0.6);
  const fly = gait.go * (gait.kind === 'gallop' ? 1.4 : 1);
  const end: Spot = [-27 - fly * 13, -16 - fly * 14 + sway];
  blob(
    pen,
    [
      [-19.5, -38.5],
      [-25, -37.5 + sway * 0.2],
      [-28.5 - fly * 8, -30 - fly * 7 + sway * 0.4],
      end,
      [-26 - fly * 6, -21 - fly * 7],
      [-23.5, -29],
      [-20.5, -33],
    ],
    ink,
  );
  pen.beginPath();
  for (let hair = 0; hair < 5; hair += 1)
    gouge(
      pen,
      end[0] + 3 + hair * 0.5,
      end[1] - 4 + hair * 0.8,
      8 + (hair % 3) * 2,
      0.8,
      2.9 - hair * 0.35 - fly * 0.2,
    );
  pen.fill(ink);
  cuts(pen, cut, [
    [-23, -35, 9 + fly * 6, 0.4, 2.05 + fly * 0.55],
    [-25.6, -32, 8 + fly * 5, 0.3, 1.82 + fly * 0.6],
  ]);
}

function drawBody(pen: Pen, nod: number, ink: string): void {
  blob(
    pen,
    [
      [8, -42],
      [0, -39.6],
      [-8, -40],
      [-15, -41.5],
      [-20.5, -38],
      [-22.4, -31],
      [-20, -24],
      [-13, -21.5],
      [-2, -19.6],
      [8, -20.6],
      [15, -23.5],
      [19, -29],
      [22, -36],
      [26, -42 + nod * 0.4],
      [29.5, -47 + nod],
      [33, -45 + nod],
      [37.5, -41 + nod],
      [41, -41.6 + nod],
      [41.8, -45 + nod],
      [38, -50 + nod],
      [33.5, -55.5 + nod],
      [29.5, -57.6 + nod],
      [24, -54 + nod],
      [17, -47 + nod * 0.4],
    ],
    ink,
  );
  shape(
    pen,
    [
      [27.6, -56 + nod],
      [28.4, -63 + nod],
      [31.8, -56.6 + nod],
    ],
    ink,
    0,
  );
}

function drawMane(pen: Pen, gait: Gait, nod: number, ink: string): void {
  const { phase, go } = gait;
  pen.beginPath();
  for (let index = 0; index < 9; index += 1) {
    const share = index / 8;
    gouge(
      pen,
      mix(29, 10, share),
      mix(-58, -43, share) + nod * (1 - share),
      -7 - go * 5,
      1.8,
      -0.35 + share * 0.55 - go * 0.2 + Math.sin(phase + index) * 0.1,
    );
  }
  pen.fill(ink);
}

/** The cuts that give it volume: haunch, ribs, shoulder, the muscle of the neck, the cheek and the eye. */
function drawModelling(pen: Pen, nod: number, cut: string): void {
  cuts(pen, cut, [
    [-19, -34, 13, 0.8, -0.5],
    [-17, -29, 10, 0.6, -0.42],
    [-21, -30, 8, 0.45, 1.25],
    [1, -24, 12, 0.6, 0.05],
    [3, -22.2, 9, 0.35, 0.02],
    [17, -34, 9, 0.7, -1],
    [13, -36, 10, 0.4, 1.3],
    [24, -46 + nod * 0.7, 8, 0.6, -0.95],
    [26.5, -52 + nod * 0.8, 9, 0.35, 2.35],
    [36, -44.5 + nod, 4.5, 0.4, -0.3],
  ]);
  dot(pen, 34.4, -50.2 + nod, 0.8, cut);
  dot(pen, 40.2, -43.6 + nod, 0.55, cut);
}

function drawTack(pen: Pen, tack: Tack, nod: number, tones: Tones): void {
  const { cut, ink } = tones;
  if (tack === 'bare') return;
  // The bridle: cheek strap, nose band and the rein.
  line(
    pen,
    [
      [30, -56.5 + nod],
      [35.5, -43.5 + nod],
    ],
    cut,
    0.8,
  );
  line(
    pen,
    [
      [37.2, -50.4 + nod],
      [33.6, -45.6 + nod],
    ],
    cut,
    0.8,
  );
  if (tack === 'harness') {
    line(
      pen,
      [
        [17, -46],
        [20, -38],
        [15, -28],
      ],
      cut,
      1.5,
    );
    line(
      pen,
      [
        [19, -33],
        [0, -31],
        [-21, -31],
      ],
      cut,
      1,
    );
    line(
      pen,
      [
        [-6, -40],
        [-6, -20.5],
      ],
      cut,
      0.9,
    );
    return;
  }
  // A saddle cloth with a stitched edge, and the girth under the belly.
  shape(
    pen,
    [
      [-10, -43],
      [8, -43.5],
      [9, -31],
      [-11, -30],
    ],
    ink,
    0.2,
  );
  line(
    pen,
    [
      [-9.6, -40],
      [-9.6, -31.4],
      [7.8, -32.4],
      [7.4, -41],
    ],
    cut,
    0.8,
    [2.2, 1.2],
  );
  line(
    pen,
    [
      [1, -31],
      [3, -20.5],
    ],
    cut,
    1,
  );
}

export interface Horse {
  readonly gait: Gait;
  readonly tones: Tones;
  readonly tack: Tack;
  /** The farther of a pair is a shade blacker, so that the two do not melt together. */
  readonly behind?: boolean;
}

/** A horse in side view with its hooves on 0, some 84 long and 63 high, facing right. */
export function drawHorse(pen: Pen, { gait, tones, tack, behind = false }: Horse): void {
  const { phase, go, kind } = gait;
  const gallop = kind === 'gallop';
  const sink = Math.sin(phase * (gallop ? 1 : 2)) * (gallop ? 2.2 : 1.3) * go;
  const nod = Math.sin(phase * (gallop ? 1 : 2) + 0.8) * 1.7 * go + gait.nod;
  const far = tones.ink === INK ? '#0A0906' : tones.mid;
  const near = behind ? far : tones.ink;
  const cut = behind ? tones.mid : tones.cut;
  // A trot moves legs in crossed pairs, a gallop moves the fore pair and then the hind pair.
  const pair = gallop ? 0.55 : Math.PI + 0.5;
  pen.save();
  pen.translate(0, sink - (gallop ? go * 2.6 : 0));
  if (gallop) {
    pen.translate(0, -28);
    pen.rotate(Math.sin(phase + 1.3) * 0.06 * go);
    pen.translate(0, 28);
  }
  drawLeg(pen, gait, { root: [12, -26], phase: phase + pair, front: true, colour: far }, sink);
  drawLeg(
    pen,
    gait,
    { root: [-15, -27], phase: phase + (gallop ? Math.PI + 0.55 : 0.5), front: false, colour: far },
    sink,
  );
  drawTail(pen, gait, near, cut);
  drawBody(pen, nod, near);
  drawMane(pen, gait, nod, near);
  drawModelling(pen, nod, cut);
  drawTack(pen, tack, nod, { ...tones, ink: near, cut });
  drawLeg(pen, gait, { root: [14, -25], phase, front: true, colour: near }, sink);
  drawLeg(pen, gait, { root: [-17, -27], phase: phase + Math.PI, front: false, colour: near }, sink);
  cuts(pen, cut, [[-18.4, -25, 7, 0.45, 1.85]]);
  pen.restore();
}

export const horse: DrawThing = (pen, look) => {
  const go = look.is('running');
  const gait: Gait = {
    kind: 'gallop',
    // Without travel it holds the longest moment of the stride, which anyone reads as running.
    phase: look.moving > 0 ? look.travelled * 0.11 : 1.25,
    go,
    nod: Math.sin(look.time * 0.9 + look.seed) * 1.1 * (1 - go),
  };
  drawHorse(pen, { gait, tones: look.tones, tack: 'bare' });
};
