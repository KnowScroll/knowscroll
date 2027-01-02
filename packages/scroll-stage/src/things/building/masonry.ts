import { box, cuts, shape, type Gouge } from '../../pen/marks.js';
import { series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { type Tones, YELLOW } from '../../pen/tones.js';

export interface Roof {
  /** Where the eaves end on the left and on the right, and how high they are. */
  readonly left: number;
  readonly right: number;
  readonly eave: number;
  /** The top, and how far its two ends stand in from the eaves. */
  readonly ridge: number;
  readonly inset: number;
}

/** A hipped roof with rows of slates cut into it. An inset of half the width makes a point. */
export function slates(pen: Pen, roof: Roof, tones: Tones, seed = 1): void {
  const { left, right, eave, ridge, inset } = roof;
  shape(
    pen,
    [
      [left, eave],
      [left + inset, ridge],
      [right - inset, ridge],
      [right, eave],
    ],
    tones.ink,
    0.45,
    seed,
  );
  const next = series(seed * 17 + 3);
  const rows = Math.max(1, Math.floor((eave - ridge) / 4.5));
  const gouges: Gouge[] = [];
  for (let row = 1; row <= rows; row += 1) {
    const share = row / (rows + 1);
    const y = ridge + (eave - ridge) * share;
    const from = left + inset * (1 - share) + 2;
    const to = right - inset * (1 - share) - 2;
    for (let x = from + next() * 6; x < to - 4; x += 7 + next() * 9) {
      gouges.push([x, y + next(), Math.min(3 + next() * 6, to - x), 0.55, 0.03]);
    }
  }
  cuts(pen, tones.mid, gouges);
  cuts(pen, tones.cut, [[left + 1, eave - 0.9, right - left - 2, 0.7]]);
}

/** A row of broad steps up to a door. */
export function steps(pen: Pen, x: number, width: number, count: number, tones: Tones): void {
  for (let step = 0; step < count; step += 1) {
    const spread = (count - step - 1) * 4;
    box(pen, x - width / 2 - spread, -(step + 1) * 3, width + spread * 2, 3.4, tones.ink, 0.25);
    cuts(pen, tones.cut, [[x - width / 2 - spread + 2, -(step + 1) * 3 + 0.8, width + spread * 2 - 4, 0.5]]);
  }
}

/** A pale fluted column with a foot and a head, as on a bank or a court. */
export function column(
  pen: Pen,
  { x, top, bottom, width }: { x: number; top: number; bottom: number; width: number },
  tones: Tones,
): void {
  const half = width / 2;
  shape(
    pen,
    [
      [x - half, top],
      [x + half, top],
      [x + half - 0.6, bottom],
      [x - half + 0.6, bottom],
    ],
    tones.paper,
    0.3,
    x,
  );
  cuts(pen, tones.ink, [
    [x - half * 0.3, top + 3, bottom - top - 6, width * 0.05, Math.PI / 2],
    [x + half * 0.4, top + 3, bottom - top - 6, width * 0.07, Math.PI / 2],
  ]);
  box(pen, x - half - 2, top - 3, width + 4, 4, tones.paper, 0.2);
  box(pen, x - half - 2, bottom - 1, width + 4, 4, tones.paper, 0.2);
}

/** A flag on its pole, in the wind. The flag of the thread is yellow. */
export function flag(
  pen: Pen,
  { x, foot, top, length }: { x: number; foot: number; top: number; length: number },
  { time, thread, tones }: { time: number; thread: boolean; tones: Tones },
): void {
  box(pen, x - 0.7, top, 1.4, foot - top, tones.ink, 0);
  const wave = Math.sin(time * 3.2 + x);
  const fly = length * 0.6;
  pen.beginPath();
  pen.moveTo(x, top);
  pen.quadraticCurveTo(x + length * 0.45, top - 2 + wave * 2.6, x + length, top + 1 - wave * 1.6);
  pen.lineTo(x + length - 1, top + fly - wave * 1.6);
  pen.quadraticCurveTo(x + length * 0.45, top + fly - 2 + wave * 2.6, x, top + fly);
  pen.closePath();
  pen.fill(thread ? YELLOW : tones.ink);
  cuts(pen, thread ? tones.ink : tones.cut, [
    [x + 2, top + fly * 0.5 - 0.3 + wave * 0.8, length - 5, 0.7, -wave * 0.07],
  ]);
}

/** The teeth along the top of a castle wall or a tower. */
export function battlements(
  pen: Pen,
  { from, to, y, tooth, height }: { from: number; to: number; y: number; tooth: number; height: number },
  tones: Tones,
): void {
  const count = Math.max(2, Math.round((to - from) / (tooth * 1.6)) + 1);
  const stride = (to - from - tooth) / (count - 1);
  for (let index = 0; index < count; index += 1) {
    const x = from + index * stride;
    box(pen, x, y - height, tooth, height + 1, tones.ink, 0.25);
    cuts(pen, tones.cut, [[x + 1, y - height + 1.2, tooth - 2, 0.55]]);
  }
}
