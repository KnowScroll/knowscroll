import { blob, curve, cuts, dot, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { between } from './rig.js';

interface Pose {
  readonly body: readonly Spot[];
  /** The pale underside: throat and belly. */
  readonly belly: readonly Spot[];
  readonly eye: Spot;
  readonly mouth: readonly Spot[];
  /** Hip, knee, ankle, toes. */
  readonly hind: readonly Spot[];
  /** Shoulder, elbow, fingers. */
  readonly fore: readonly Spot[];
}

const SITTING: Pose = {
  body: [
    [-13, -5],
    [-8, -11],
    [0, -14.6],
    [6, -19],
    [12, -18],
    [17.4, -13],
    [15, -9.6],
    [9, -6],
    [2, -3],
    [-9, -2],
  ],
  belly: [
    [16.4, -11.6],
    [13, -8],
    [7, -5],
    [0, -3.6],
    [6, -9.6],
    [11, -11],
  ],
  eye: [8.4, -18.4],
  mouth: [
    [17, -12.6],
    [12, -11.6],
    [6, -12.6],
  ],
  hind: [
    [-9, -7.4],
    [2, -6.6],
    [-10.6, -1.6],
    [0.6, -0.6],
  ],
  fore: [
    [6, -8],
    [5, -3.4],
    [11.4, -0.4],
  ],
};
const JUMPING: Pose = {
  body: [
    [-9, -7],
    [-5, -12],
    [1, -15.6],
    [7, -21],
    [12, -22],
    [17.6, -19],
    [15.6, -15],
    [10, -11],
    [3, -8],
    [-5, -5],
  ],
  belly: [
    [16.6, -17],
    [13.6, -13],
    [8, -10],
    [1, -8],
    [7, -13.6],
    [12, -16],
  ],
  eye: [9.4, -21.2],
  mouth: [
    [17.2, -18.4],
    [12.4, -16],
    [7, -16],
  ],
  hind: [
    [-3.6, -9.6],
    [-10.6, -6.4],
    [-14.6, -3.4],
    [-18, -0.6],
  ],
  fore: [
    [7, -11.6],
    [13, -8.4],
    [17, -10.4],
  ],
};
/** Flat on its back, belly to the sky. */
const LYING: Pose = {
  body: [
    [-10, -2],
    [-7, -8],
    [0, -10],
    [8, -9],
    [15.6, -6],
    [17.4, -2],
    [12, -0.2],
    [3, 0],
    [-3, 0],
    [-8, 0],
  ],
  belly: [
    [-7, -5.6],
    [0, -9],
    [8, -8],
    [13, -5],
    [5, -3.6],
    [-3, -3.4],
  ],
  eye: [13.4, -2.8],
  mouth: [
    [17, -4],
    [13.6, -5.4],
    [9, -4.6],
  ],
  hind: [
    [-7, -5],
    [-11.6, -13],
    [-13.6, -4.6],
    [-18, -8],
  ],
  fore: [
    [7, -7],
    [5, -13],
    [10.4, -15.6],
  ],
};

/** The great thigh: a smooth almond from hip to knee. */
function thigh(pen: Pen, from: Spot, to: Spot, wide: number, colour: string, edge: string): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const long = Math.hypot(dx, dy) || 1;
  const side = (share: number, half: number): Spot => [
    from[0] + dx * share - (dy / long) * half,
    from[1] + dy * share + (dx / long) * half,
  ];
  curve(pen, [
    side(-0.1, 0),
    side(0.32, wide / 2),
    side(0.8, wide / 3),
    side(1.08, 0),
    side(0.8, -wide / 3),
    side(0.32, -wide / 2),
  ]);
  pen.stroke(edge, 1);
  pen.fill(colour);
}

/** A thinner bone with round ends, edged so that it parts from what lies under it. */
function bone(pen: Pen, from: Spot, to: Spot, width: number, colour: string, edge: string): void {
  line(pen, [from, to], edge, width + 0.9);
  line(pen, [from, to], colour, width);
}

/** A foot or a hand: long thin toes with round tips. */
function toes(pen: Pen, [x, y]: Spot, colour: string): void {
  for (const [dx, dy] of [
    [3.6, -0.4],
    [3.2, 0.5],
    [2.2, -1.9],
  ] as const) {
    line(
      pen,
      [
        [x, y],
        [x + dx, y + dy],
      ],
      colour,
      0.9,
    );
    dot(pen, x + dx, y + dy, 0.7, colour);
  }
}

/** The folded hind leg: a great thigh, a shank doubled back under it and a long foot. */
function hindLeg(pen: Pen, [hip, knee, ankle, tip]: readonly Spot[], colour: string, edge: string): void {
  if (!hip || !knee || !ankle || !tip) return;
  bone(pen, ankle, tip, 1.9, colour, edge);
  bone(pen, knee, ankle, 3.2, colour, edge);
  thigh(pen, hip, knee, 8.4, colour, edge);
  toes(pen, tip, colour);
}

function foreLeg(pen: Pen, [shoulder, elbow, hand]: readonly Spot[], colour: string, edge: string): void {
  if (!shoulder || !elbow || !hand) return;
  bone(pen, shoulder, elbow, 2.9, colour, edge);
  bone(pen, elbow, hand, 1.9, colour, edge);
  toes(pen, hand, colour);
}

function poseOf(look: Look): Pose {
  const jumping = look.is('jumping');
  const lying = look.is('lying');
  const mix = (key: 'body' | 'belly' | 'mouth' | 'hind' | 'fore'): Spot[] =>
    between(between(SITTING[key], JUMPING[key], jumping), LYING[key], lying);
  const [eye] = between(between([SITTING.eye], [JUMPING.eye], jumping), [LYING.eye], lying);
  return {
    body: mix('body'),
    belly: mix('belly'),
    mouth: mix('mouth'),
    hind: mix('hind'),
    fore: mix('fore'),
    eye: eye ?? SITTING.eye,
  };
}

/** A frog: sitting with its throat going, leaping, or laid out flat on its back. */
export const frog: DrawThing = (pen, look) => {
  const { ink, cut, mid, paper } = look.tones;
  const lying = look.is('lying');
  const pose = poseOf(look);
  const gulp = Math.sin(look.time * 5 + look.seed) * 0.6 * look.is('sitting');
  const shift = ([x, y]: Spot): Spot => [x - 2.6, y - 1];
  hindLeg(pen, pose.hind.map(shift), mid, ink);
  foreLeg(pen, pose.fore.map(shift), mid, ink);
  blob(pen, pose.body, ink);
  blob(
    pen,
    pose.belly.map(([x, y], index): Spot => [x, y + (index < 3 ? gulp : 0)]),
    paper,
  );
  // The eye stands up out of the head like a button.
  const [eyeX, eyeY] = pose.eye;
  dot(pen, eyeX, eyeY, 3.9, ink);
  if (lying < 0.5) {
    dot(pen, eyeX + 0.3, eyeY, 2.6, paper);
    dot(pen, eyeX + 0.8, eyeY, 1.3, ink);
  } else
    line(
      pen,
      [
        [eyeX - 2, eyeY + 0.4],
        [eyeX + 2, eyeY - 0.4],
      ],
      paper,
      0.7,
    );
  curve(pen, pose.mouth, false);
  pen.stroke(lying > 0.5 ? ink : cut, 0.6);
  hindLeg(pen, pose.hind, ink, cut);
  foreLeg(pen, pose.fore, ink, cut);
  for (const [x, y, size] of [
    [-5, -9.6, 1],
    [-1.4, -11.6, 0.8],
    [2.6, -13, 0.9],
  ] as const) {
    if (lying < 0.5) dot(pen, x + (look.is('jumping') > 0.5 ? 2 : 0), y - look.is('jumping') * 2, size, cut);
  }
  cuts(pen, cut, [[-6, -7, 8, 0.35, -0.55]]);
};
