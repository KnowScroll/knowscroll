import { blob, bricks, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER } from '../../pen/tones.js';
import { cord, faded, piece, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';
import { pin, polar } from './linkage.js';

const AXLE: Spot = [2, -59];
const RADIUS = 50;
const BUCKETS = 20;

/** The stone footing that carries the axle. */
function footing(pen: Pen, stuff: Stuff): void {
  piece(
    pen,
    [
      [-14, AXLE[1] + 2],
      [18, AXLE[1] + 2],
      [28, 0],
      [-24, 0],
    ],
    stuff,
    0.5,
  );
  bricks(pen, { x: -16, y: -52, width: 36, height: 50 }, stuff.cut, 26, 3);
}

/** The wheel: two wooden rims, the spokes and a bucket at every step round it, full on the side that goes down. */
function wheel(pen: Pen, turn: number, flow: number, stuff: Stuff): void {
  const { cut } = stuff;
  for (let spoke = 0; spoke < 8; spoke += 1) {
    const angle = turn + (spoke / 8) * TAU;
    line(pen, [AXLE, polar(AXLE, angle, RADIUS - 9)], INK, 4.6);
    line(
      pen,
      [polar(AXLE, angle, 10), polar(AXLE, angle, RADIUS - 12)],
      stuff.thread ? stuff.body : cut,
      stuff.thread ? 2.6 : 0.6,
    );
  }
  for (const radius of [RADIUS - 11, RADIUS]) {
    ring(pen, AXLE[0], AXLE[1], radius, 4.2, INK);
    if (stuff.thread) ring(pen, AXLE[0], AXLE[1], radius, 2.4, stuff.body);
    else ring(pen, AXLE[0], AXLE[1], radius + 1, 0.6, cut);
  }
  for (let bucket = 0; bucket < BUCKETS; bucket += 1) {
    const angle = turn + (bucket / BUCKETS) * TAU;
    const step = TAU / BUCKETS;
    const scoop: readonly Spot[] = [
      polar(AXLE, angle, RADIUS - 10),
      polar(AXLE, angle + step * 0.2, RADIUS + 5),
      polar(AXLE, angle + step * 0.82, RADIUS + 5),
    ];
    // Water stays in the buckets from where the flume fills them until they tip it out near the bottom.
    const at = Math.atan2(Math.sin(angle + step / 2), Math.cos(angle + step / 2));
    faded(pen, at > -1.5 && at < 0.95 ? flow : 0, () =>
      blob(
        pen,
        [
          polar(AXLE, angle + step * 0.1, RADIUS - 8),
          polar(AXLE, angle + step * 0.3, RADIUS + 2),
          polar(AXLE, angle + step * 0.75, RADIUS + 2),
          polar(AXLE, angle + step * 0.6, RADIUS - 8),
        ],
        WATER,
      ),
    );
    line(pen, scoop, INK, 2.2);
  }
  pin(pen, AXLE, 9, stuff);
}

/** The trough on its post that brings the water over the top, with the sluice board that shuts it off. */
function flume(pen: Pen, flow: number, time: number, stuff: Stuff): void {
  const { cut } = stuff;
  piece(
    pen,
    [
      [-58, -112],
      [-52, -112],
      [-50, 0],
      [-60, 0],
    ],
    stuff,
    0.3,
  );
  line(
    pen,
    [
      [-55, -70],
      [-44, -108],
    ],
    INK,
    3,
  );
  faded(pen, flow, () => {
    shape(
      pen,
      [
        [-65, -123.6],
        [-4, -119],
        [-4, -115],
        [-65, -118],
      ],
      WATER,
      0,
    );
    for (let glint = 0; glint < 4; glint += 1) {
      const x = -60 + ((time * 26 + glint * 15) % 54);
      line(
        pen,
        [
          [x, -121.6 + (x + 60) * 0.07],
          [x + 6, -121.2 + (x + 60) * 0.07],
        ],
        PAPER,
        0.9,
      );
    }
  });
  piece(
    pen,
    [
      [-65, -118],
      [-4, -114],
      [-4, -109],
      [-65, -112],
    ],
    stuff,
    0.2,
  );
  cuts(pen, cut, [[-60, -114.6, 44, 0.4, 0.07]]);
  // The sluice: up while the water runs, down across the trough to stop it.
  const gate = -138 + (1 - flow) * 12;
  for (const x of [-46, -36])
    line(
      pen,
      [
        [x, -112],
        [x, -140],
      ],
      INK,
      2.4,
    );
  piece(
    pen,
    [
      [-47, gate],
      [-35, gate],
      [-35, gate + 14],
      [-47, gate + 14],
    ],
    stuff,
    0.2,
  );
  line(
    pen,
    [
      [-45, gate + 7],
      [-37, gate + 7],
    ],
    cut,
    0.8,
  );
}

/** The fall from the lip into the buckets, the spray below and the stream running away underneath. */
function water(pen: Pen, flow: number, look: Look): void {
  faded(pen, flow, () => {
    const fall: readonly Spot[] = [
      [-4, -117],
      [9, -116],
      [17, -109],
      [19, -99],
    ];
    cord(pen, fall, INK, 6.6);
    cord(pen, fall, WATER, 4.6);
    for (let drop = 0; drop < 5; drop += 1) {
      const age = (look.time * 2 + drop / 5) % 1;
      dot(pen, 1 + age * 19 + (drop % 2) * 2, -117 + age * age * 22, 1.1, PAPER);
    }
    for (let drop = 0; drop < 9; drop += 1) {
      const age = (look.time * 1.6 + drop * 0.23) % 1;
      const x = 30 + ((drop * 7) % 22) + age * 8;
      const y = -18 + age * age * 16 - Math.sin(age * Math.PI) * 5;
      dot(pen, x, y, 2, INK);
      dot(pen, x, y, 1.3, WATER);
    }
  });
  // The race under the wheel: it runs when the wheel is fed and lies flat when it is not.
  shape(
    pen,
    [
      [-42, -5],
      [66, -5],
      [64, 0],
      [-40, 0],
    ],
    WATER,
    0.4,
  );
  line(
    pen,
    [
      [-42, -5],
      [66, -5],
      [64, 0],
      [-40, 0],
      [-42, -5],
    ],
    INK,
    0.9,
  );
  for (let ripple = 0; ripple < 6; ripple += 1) {
    const x = -36 + ((ripple * 17 + look.time * 18 * flow) % 94);
    line(
      pen,
      [
        [x, -2.8 + (ripple % 2) * 1.4],
        [x + 8, -2.8 + (ripple % 2) * 1.4],
      ],
      PAPER,
      0.8,
    );
  }
}

/** An overshot water wheel: turning under the weight of the water in its buckets, or still with the sluice shut. */
export const waterwheel: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const flow = look.is('turning');
  // The water comes over going right, so the wheel goes round that way.
  const turn = 0.12 + look.time * 0.75 * flow;
  footing(pen, stuff);
  flume(pen, flow, look.time, stuff);
  wheel(pen, turn, flow, stuff);
  water(pen, flow, look);
  shape(
    pen,
    [
      [-66, -2],
      [-58, -12],
      [-46, -8],
      [-40, 0],
      [-66, 0],
    ],
    stuff.thread ? stuff.mid : WARM[3],
    0.6,
  );
};
