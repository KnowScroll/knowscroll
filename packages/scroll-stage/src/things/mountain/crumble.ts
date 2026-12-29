import { dot, gouge, line, shape, type Spot } from '../../pen/marks.js';
import { chance, clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import { faded, turned } from '../kit.js';
import type { Look } from '../look.js';

/** The raw edge that is left where the lip of the cliff tore away. */
const SCAR: readonly Spot[] = [
  [52, -150],
  [57, -141],
  [50, -133],
  [62, -123],
  [72, -127],
  [83, -120],
];

/** Keeps a cliff's drawing to what still stands: everything but the piece beyond the scar. */
export function withoutLip(pen: Pen): void {
  pen.beginPath();
  pen.moveTo(-200, 40);
  pen.lineTo(-200, -220);
  pen.lineTo(52, -220);
  for (const spot of SCAR) pen.lineTo(...spot);
  pen.lineTo(200, -120);
  pen.lineTo(200, 40);
  pen.closePath();
  pen.clip();
}

/** The piece that broke off, with its turf still on it, around its own middle. */
function lip(pen: Pen, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  shape(
    pen,
    [
      [-19, -16],
      [-11, -18],
      [15, -17],
      [21, -6],
      [12, 14],
      [1, 7],
      [-9, 11],
      [-21, 2],
      [-14, -6],
    ],
    ink,
    0.8,
    7,
  );
  shape(
    pen,
    [
      [4, -12],
      [15, -12],
      [18, -5],
      [10, 9],
      [3, 3],
      [7, -4],
    ],
    paper,
    0.8,
    3,
  );
  line(
    pen,
    [
      [-19, -16.6],
      [-11, -18.4],
      [15, -17.4],
    ],
    cut,
    1.4,
  );
  pen.beginPath();
  for (let tuft = 0; tuft < 7; tuft += 1)
    for (const lean of [-0.4, 0, 0.45]) gouge(pen, -17 + tuft * 5, -17, 6.4, 0.9, -Math.PI / 2 + lean);
  pen.fill(ink);
  // Torn roots trail from it.
  for (const x of [-14, -2])
    line(
      pen,
      [
        [x, 8],
        [x - 3, 15],
        [x - 1, 20],
      ],
      ink,
      0.9,
    );
}

/** Stones that go on dropping from a break at `x, y`, and the dust of it. */
function rubble(pen: Pen, [x, y]: Spot, drift: number, { time, tones }: Look): void {
  for (let stone = 0; stone < 9; stone += 1) {
    const age = (((time * 0.45 + chance(stone)) % 1) + 1) % 1;
    const at = x + chance(stone + 4) * 24 + age * drift;
    const high = y + age * age * (90 + chance(stone + 8) * 30);
    dot(pen, at, high, 1.4 + chance(stone + 2) * 2.6, tones.ink);
  }
  faded(pen, 0.75, () => {
    for (let puff = 0; puff < 5; puff += 1) {
      const breathe = 1 + Math.sin(time * 1.4 + puff * 2) * 0.12;
      dot(pen, x + puff * 6 - 4, y + 2 - chance(puff + 6) * 9, (3.4 + chance(puff) * 3.6) * breathe, WARM[1]);
    }
  });
}

/** The lip of a cliff tearing off and falling: it tips, parts from the edge and drops, and the scar shows its roots. */
export function cliffBreaks(pen: Pen, share: number, look: Look): void {
  if (share <= 0) return;
  const { ink, mid, cut } = look.tones;
  const open = clamp(share * 3);
  faded(pen, open, () => {
    line(pen, SCAR, mid, 2.4);
    line(pen, SCAR, cut, 0.6);
    for (const [x, y, long] of [
      [52, -146, 11],
      [50, -133, 15],
      [62, -123, 9],
      [73, -126, 13],
    ] as const)
      line(
        pen,
        [
          [x, y],
          [x + 4, y + long * 0.45],
          [x + 2.4, y + long],
        ],
        ink,
        0.9,
      );
    rubble(pen, [56, -134], 20, look);
  });
  // It hangs for a moment, tipping, and then drops away from the face.
  const tip = clamp(share / 0.35);
  const drop = clamp((share - 0.3) / 0.7);
  turned(pen, 71 + tip * 8 + drop * 36, -136 + tip * 4 + drop * drop * 62, tip * 0.3 + drop * 0.75, () =>
    lip(pen, look),
  );
}

/** On a summit or a volcano it is a slide of rock down the flank. */
export function rockSlide(pen: Pen, share: number, from: Spot, look: Look): void {
  if (share <= 0) return;
  const [x, y] = from;
  faded(pen, clamp(share * 2.5), () => {
    for (let rock = 0; rock < 6; rock += 1) {
      // The first to break away has gone furthest; the last is only just leaving.
      const along = clamp(share * 1.25 - rock * 0.09) * (1 - rock * 0.15);
      const size = 8 + chance(rock + 3) * 8;
      // Down the flank, hopping as it goes.
      const at = x + along * 100;
      // Leaping clear of the slope, or black rock would not be seen on black rock.
      const high = y + along * (-y - 16) - Math.abs(Math.sin(along * 14 + rock)) * 20 - 12;
      turned(pen, at, high, along * 9 + rock * 2.3, () => {
        shape(
          pen,
          [
            [-size, 0],
            [-size * 0.4, -size * 0.9],
            [size * 0.7, -size * 0.6],
            [size, size * 0.3],
            [-size * 0.1, size * 0.8],
          ],
          look.tones.ink,
          0.5,
          rock + 2,
        );
        shape(
          pen,
          [
            [-size * 0.55, -size * 0.1],
            [-size * 0.3, -size * 0.65],
            [size * 0.45, -size * 0.42],
          ],
          look.tones.paper,
          0.3,
          rock + 4,
        );
      });
    }
    rubble(pen, [x + 6, y + 10], 36, look);
  });
}
