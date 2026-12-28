import { curve, dot, line, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, PAPER, RUST, WARM } from '../../pen/tones.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';

/** A red cell: a disc pressed hollow on both faces, seen at a tilt. */
function redCell(pen: Pen, tilt: number, face: number, { tones }: Look): void {
  const { ink } = tones;
  const flat = 0.45 + face * 0.5;
  pen.save();
  pen.rotate(tilt);
  pen.beginPath();
  pen.ellipse(0, 3.4 * (1 - face), 22, 22 * flat, 0, 0, TAU);
  pen.stroke(ink, 3);
  pen.fill(ink);
  pen.beginPath();
  pen.ellipse(0, 0, 21, 21 * flat, 0, 0, TAU);
  pen.stroke(ink, 2);
  pen.fill(RUST);
  pen.beginPath();
  pen.ellipse(0, 0.6, 10.6, 10.6 * flat * 0.92, 0, 0, TAU);
  pen.fill(FLESH);
  pen.beginPath();
  pen.ellipse(0, 0.6, 10.6, 10.6 * flat * 0.92, 0, Math.PI * 0.95, Math.PI * 2.05);
  pen.stroke(ink, 1.6);
  pen.beginPath();
  pen.ellipse(0, 0, 17, 17 * flat, 0, 3.5, 4.7);
  pen.stroke(PAPER, 1.8);
  pen.restore();
}

/** A white cell: larger, ruffled at the edge, grainy, with a nucleus in lobes. */
function whiteCell(pen: Pen, turn: number, { tones, time }: Look): void {
  const { ink } = tones;
  const edge = Array.from({ length: 14 }, (_, index): Spot => {
    const angle = (index / 14) * TAU;
    const reach =
      22 + (index % 2) * 2.6 + chance(index + turn * 9) * 2.6 + Math.sin(time * 2 + index * 1.7 + turn) * 0.9;
    return [Math.cos(angle) * reach, Math.sin(angle) * reach * 0.94];
  });
  curve(pen, edge);
  pen.stroke(ink, 2.6);
  pen.fill(PAPER);
  pen.save();
  pen.rotate(turn);
  const lobes: readonly (readonly [number, number, number])[] = [
    [-9, -5, 7.4],
    [3, -10, 6.4],
    [8, 3, 7],
    [-2, 9, 5.6],
  ];
  line(
    pen,
    lobes.map(([x, y]): Spot => [x, y]),
    ink,
    3.4,
  );
  for (const [x, y, radius] of lobes) {
    dot(pen, x, y, radius, ink);
    dot(pen, x, y, radius - 1.6, WARM[3]);
    dot(pen, x - 1.6, y - 1.4, 1.1, ink);
    dot(pen, x + 1.8, y + 1, 0.8, ink);
  }
  pen.restore();
  for (let grain = 0; grain < 18; grain += 1) {
    const [angle, out] = [chance(grain + turn) * TAU, 13 + chance(grain + 20) * 6];
    dot(pen, Math.cos(angle) * out, Math.sin(angle) * out, 0.9, ink);
  }
}

/** Blood cells, red or white, hanging still or swept along. */
export const blood: DrawThing = (pen, look) => {
  const flowing = 1 - look.is('still');
  const white = look.look === 'white-cells';
  herd(pen, look.count, { width: 220, height: 100, one: [62, 50], strew: 0.8 }, ({ index }) => {
    const phase = index * 1.93 + look.seed;
    const run = Math.sin(look.time * 2.4 + phase) * 3 * flowing;
    pen.save();
    pen.translate(run + 5 * flowing, -25 + Math.cos(look.time * 1.7 + phase) * 1.6 * flowing);
    if (flowing > 0.02) {
      pen.save();
      pen.fade(flowing);
      for (const [y, long] of [
        [-10, 9],
        [1, 14],
        [11, 8],
      ] as const) {
        line(
          pen,
          [
            [-25, y],
            [-25 - long, y],
          ],
          look.tones.ink,
          1.8,
        );
      }
      pen.restore();
    }
    if (white) whiteCell(pen, chance(index) * TAU + look.time * 0.7 * flowing, look);
    else
      redCell(
        pen,
        (chance(index + 5) - 0.5) * 1.3,
        chance(index + 11) * 0.9 + Math.sin(look.time * 1.6 + phase) * 0.1 * flowing,
        look,
      );
    pen.restore();
  });
};
