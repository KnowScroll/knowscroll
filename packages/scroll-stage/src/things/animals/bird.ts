import { blob, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';
import { CROW, GULL, KINDS, PIGEON, type Kind } from './bird-kinds.js';
import { between } from './rig.js';
import { segment } from '../segment.js';

function head(pen: Pen, kind: Kind, look: Look): void {
  const { ink, paper } = look.tones;
  dot(pen, 0, 0, 4.4, ink);
  dot(pen, 0, 0, 3.6, kind.head(look));
  shape(pen, kind.beak, kind === CROW ? ink : look.tones.mid, 0);
  line(pen, [...kind.beak, kind.beak[0] ?? [0, 0]], ink, 0.6);
  segment(pen, [3.4, 0.6], [8, 0.8], ink, 0.5);
  dot(pen, 1, -1.2, 1, paper);
  dot(pen, 1.2, -1.2, 0.6, ink);
}

/** One wing at this moment of its beat: `lift` 1 raised high, -1 swept down. */
function wing(pen: Pen, kind: Kind, lift: number, colour: string, look: Look): void {
  const { ink, cut } = look.tones;
  const spots = kind.wing.map(([x, y]): Spot => [x + Math.abs(y) * (lift < 0 ? 0.25 * -lift : 0), y * lift]);
  blob(pen, spots, colour);
  pen.stroke(ink, 1.1);
  if (kind === GULL) {
    const [, , third, tip, fifth] = spots;
    if (third && tip && fifth) blob(pen, [third, tip, fifth], ink);
  }
  if (kind === PIGEON) {
    for (const x of [-4, -7.6]) segment(pen, [x, -lift * 2], [x - 4, -lift * 8], ink, 1.3);
  }
  if (kind === CROW) cuts(pen, cut, [[0, -lift * 5, 9, 0.45, lift > 0 ? 3.9 : 2.4]]);
}

function flying(pen: Pen, kind: Kind, phase: number, look: Look): void {
  const { ink } = look.tones;
  const beat = Math.sin(look.time * (kind === GULL ? 5 : 8) + phase);
  // Mostly raised, for that is what says a bird in the air; a gull glides and hardly beats at all.
  const stroke = kind === GULL ? 0.78 + beat * 0.22 : 0.34 + beat * 0.76;
  const lift = Math.abs(stroke) < 0.3 ? (stroke < 0 ? -0.3 : 0.3) : stroke;
  pen.save();
  pen.translate(0, -12 + beat * 0.9);
  pen.save();
  pen.translate(7, -3);
  pen.rotate(0.42);
  wing(pen, kind, lift * 1.05, kind === GULL ? look.tones.mid : WARM[3], look);
  pen.restore();
  blob(pen, kind.tail, kind.body(look));
  pen.stroke(ink, 0.9);
  blob(
    pen,
    [
      [-10, -1],
      [-5, -4],
      [4, -4.6],
      [10, -2],
      [8, 2],
      [1, 4.4],
      [-6, 3],
    ],
    kind.body(look),
  );
  pen.stroke(ink, 1.1);
  pen.save();
  pen.translate(10.4, -3);
  head(pen, kind, look);
  pen.restore();
  pen.save();
  pen.translate(1, -1.6);
  pen.rotate(-0.14);
  pen.scale(1.12);
  wing(pen, kind, lift, kind.body(look), look);
  pen.restore();
  pen.restore();
}

function feetAndTail(pen: Pen, kind: Kind, look: Look): void {
  const { ink, paper } = look.tones;
  for (const x of [-0.6, 3.4]) {
    segment(pen, [x - 1, -7], [x, -0.8], ink, 1.1);
    line(
      pen,
      [
        [x - 2, -0.4],
        [x, -0.8],
        [x + 2.6, -0.4],
      ],
      ink,
      0.9,
    );
  }
  blob(
    pen,
    between(
      kind.tail,
      [
        [-8, -8],
        [-17, -3.4],
        [-15, -1.4],
        [-6, -5],
      ],
      1,
    ),
    kind === GULL ? paper : kind.body(look),
  );
  pen.stroke(ink, 0.9);
}

function foldedBody(pen: Pen, kind: Kind, look: Look): void {
  const { ink, cut } = look.tones;
  blob(
    pen,
    [
      [-9, -6],
      [-5, -12],
      [2, -17],
      [8, -18],
      [10, -13],
      [7, -8],
      [1, -5.4],
      [-6, -4.6],
    ],
    kind.body(look),
  );
  pen.stroke(ink, 1.1);
  blob(
    pen,
    [
      [-13, -4.6],
      [-7, -11],
      [2, -13.6],
      [5, -11],
      [0, -8],
      [-7, -6],
    ],
    kind === GULL ? look.tones.mid : kind.body(look),
  );
  pen.stroke(ink, 0.9);
  if (kind === GULL)
    blob(
      pen,
      [
        [-13.6, -4],
        [-8, -8.6],
        [-6, -6.6],
      ],
      ink,
    );
  if (kind === PIGEON) for (const x of [-7, -4]) segment(pen, [x, -10 - (x + 4) * -0.3], [x + 2.4, -6.6], ink, 1.3);
  if (kind === CROW)
    cuts(pen, cut, [
      [-10, -5.6, 11, 0.5, -0.5],
      [-5, -10, 8, 0.4, -0.45],
    ]);
}

/** Upright on its two feet, wings folded along its sides. */
function sitting(pen: Pen, kind: Kind, phase: number, look: Look): void {
  const bob = Math.sin(look.time * 1.4 + phase) * 0.6;
  feetAndTail(pen, kind, look);
  foldedBody(pen, kind, look);
  pen.save();
  pen.translate(7.6, -19 + bob);
  pen.rotate(Math.sin(look.time * 0.7 + phase) * 0.1);
  head(pen, kind, look);
  pen.restore();
}

/** A bird, or a flight of them: gull, crow or pigeon. */
export const bird: DrawThing = (pen, look) => {
  const kind = KINDS[look.look] ?? GULL;
  const perched = look.is('sitting');
  herd(pen, look.count, { width: 40, height: 28, one: [38, 28], strew: mix(1, 0.15, perched) }, ({ index }) => {
    const phase = index > 0 ? chance(index) * 6 : look.seed;
    if (perched < 0.5) flying(pen, kind, phase, look);
    else sitting(pen, kind, phase, look);
  });
};
