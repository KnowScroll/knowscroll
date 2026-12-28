import { box, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { faded, lettered, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The stone step, the two posts and the lintel. */
function drawFrame(pen: Pen, { cut, ink }: { readonly cut: string; readonly ink: string }): void {
  shape(
    pen,
    [
      [-32, 0],
      [-30, -4],
      [30, -4],
      [32, 0],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [-30, -3],
      [-30, -100],
      [-24.6, -100],
      [-24.6, -3],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [24.6, -3],
      [24.6, -100],
      [30, -100],
      [30, -3],
    ],
    ink,
    0.3,
  );
  shape(
    pen,
    [
      [-32, -100],
      [-31, -107],
      [31, -108],
      [32, -100],
    ],
    ink,
    0.3,
  );
  cuts(pen, cut, [
    [-27.6, -8, 40, 0.45, -1.57],
    [-27.2, -56, 38, 0.45, -1.57],
    [27.4, -10, 46, 0.45, -1.57],
    [27.8, -62, 30, 0.45, -1.57],
    [-27, -104, 24, 0.5],
    [4, -104.4, 22, 0.5],
    [-24, -1.8, 16, 0.4],
    [8, -2, 18, 0.4],
  ]);
}

/** What is behind the door: a lit room, and the light it throws out over the step. */
function drawLight(pen: Pen, open: number, thread: boolean): void {
  if (open <= 0.01) return;
  shape(
    pen,
    [
      [-24.6, -4],
      [-24.6, -100],
      [24.6, -100],
      [24.6, -4],
    ],
    thread ? YELLOW : CREAM,
    0,
  );
  shape(
    pen,
    [
      [-24.6, -4],
      [-24.6, -100],
      [-6, -90],
      [-6, -16],
    ],
    thread ? YELLOW_LIGHT : PAPER,
    0,
  );
  // Boards of the floor running into the room.
  for (const [x, far] of [
    [-18, -8],
    [-4, -2],
    [10, 3],
    [21, 9],
  ] as const)
    line(
      pen,
      [
        [x, -4],
        [far, -24],
      ],
      INK,
      0.6,
    );
  line(
    pen,
    [
      [-24.6, -24],
      [24.6, -24],
    ],
    INK,
    0.8,
  );
  faded(pen, open, () => pen.glow(8, -48, 74, thread ? YELLOW_RGB : [235, 216, 172], 0.55));
}

/**
 * The leaf of the door with four panels, its plate and its handle. It hangs on the left: `wide` is how much of its width is
 * still seen as it swings toward us.
 */
function drawLeaf(pen: Pen, wide: number, stuff: Stuff, sign: string): void {
  const { body, cut, thread } = stuff;
  const left = -24.6;
  const right = left + 49.2 * wide;
  /** A spot `across` the leaf from its hinge, at height `y`; the free edge comes toward us and so grows. */
  const at = (across: number, y: number): Spot => {
    const nearer = (across / 49.2) * (1 - wide) * 0.14;
    return [left + across * wide, -52 + (y + 52) * (1 + nearer)];
  };
  const panel = (x: number, top: number, width: number, height: number): void => {
    const corners: readonly Spot[] = [at(x, top), at(x + width, top), at(x + width, top + height), at(x, top + height)];
    line(pen, [...corners, corners[0]!], cut, 1);
    line(pen, [at(x + 2.6, top + height - 2.6), at(x + 2.6, top + 2.6), at(x + width - 2.6, top + 2.6)], cut, 0.45);
  };
  shape(pen, [at(0, -100), at(49.2, -100), at(49.2, -4), at(0, -4)], body, 0.2);
  line(pen, [at(0, -100), at(49.2, -100), at(49.2, -4), at(0, -4), at(0, -100)], INK, 1);
  for (const x of [5.6, 27]) {
    panel(x, -93, 17, 34);
    panel(x, -38, 17, 28);
  }
  // The plate for a name.
  const plate: readonly Spot[] = [at(7, -56), at(36, -56), at(36, -43), at(7, -43)];
  shape(pen, plate, thread ? PAPER : CREAM, 0.2);
  line(pen, [...plate, plate[0]!], INK, 0.9);
  if (sign === '') cuts(pen, INK, [[at(12, -49.6)[0], -49.6, 19 * wide, 0.8]]);
  else lettered(pen, sign, { x: at(21.5, -46.6)[0], y: -46.6, width: 27 * wide, most: 8 }, INK);
  const [knobX, knobY] = at(43.8, -48.6);
  dot(pen, knobX, knobY, 3.4, thread ? INK : PAPER);
  dot(pen, knobX, knobY, 2.2, thread ? YELLOW : INK);
  ring(pen, knobX, knobY, 0.8, 0.6, thread ? INK : PAPER);
  box(pen, knobX - 0.7, knobY + 6, 1.4, 3.6, thread ? INK : PAPER, 0);
  for (const y of [-86, -20]) box(pen, left - 0.6, y, 2.4, 8, INK, 0);
  // The edge of the leaf, seen once it has swung out.
  faded(pen, 1 - wide, () => {
    shape(
      pen,
      [
        at(49.2, -100),
        [right + 3.4 * (1 - wide), at(49.2, -100)[1] + 1],
        [right + 3.4 * (1 - wide), at(49.2, -4)[1] - 1],
        at(49.2, -4),
      ],
      INK,
      0,
    );
  });
}

/** A door in its frame: shut, or swung out toward us with light behind it. */
export const door: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const open = ramp(0, 1, look.is('open'));
  const eased = open * open * (3 - 2 * open);
  if (look.thread) pen.glow(0, -52, 80, YELLOW_RGB, 0.3);
  drawLight(pen, eased, look.thread);
  // The light that lies on the ground before an open door.
  faded(pen, eased * 0.55, () =>
    shape(
      pen,
      [
        [-24, -3],
        [24, -3],
        [44, 3],
        [-14, 3],
      ],
      look.thread ? YELLOW : CREAM,
      0,
    ),
  );
  drawLeaf(pen, mix(1, 0.3, eased), stuff, look.sign);
  drawFrame(pen, { cut: look.tones.cut, ink: look.tones.ink });
};
