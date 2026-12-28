import { blob, gouge, line, shape } from '../pen/marks.js';
import { chance, clamp } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, GOLD, INK, WARM, YELLOW } from '../pen/tones.js';
import type { DrawThing } from './look.js';

/** From the front row back: how many stand in it, how large they are, where their feet are and how far into shade. */
const ROWS = [
  { places: 6, size: 0.98, foot: 0, shade: 0 },
  { places: 5, size: 0.86, foot: -5, shade: 1 },
  { places: 7, size: 0.76, foot: -10, shade: 2 },
  { places: 6, size: 0.66, foot: -15, shade: 3 },
] as const;

/** What the stalks stand out against: further rows are greyer, as far things are. */
const SHADOWS = [INK, WARM[3], '#57524A', WARM[2]] as const;
const STRAW = [CREAM, WARM[0], WARM[0], WARM[0]] as const;
const RIPE = [YELLOW, GOLD, GOLD, '#9C7A1C'] as const;

/** Where the sheaves stand, in the order they are set up: the middle of the front first. A place never moves. */
const PLACES = ROWS.flatMap((row, level) =>
  Array.from({ length: row.places }, (_, column) => {
    const index = level * 10 + column;
    const step = 100 / (row.places - 1);
    const x = -50 + column * step + (chance(index) - 0.5) * step * 0.3;
    return { x, row, index, order: Math.abs(x) / 56 + level * 0.55 + chance(index + 7) * 0.2 };
  }),
).sort((a, b) => a.order - b.order);

/** The cut stalks below the band, standing flat on the stubble. */
function drawFoot(pen: Pen, straw: string, ink: string): void {
  shape(
    pen,
    [
      [-4.6, -16],
      [4.6, -16],
      [11, 0],
      [7, -1.6],
      [4.4, 0.4],
      [1, -1.4],
      [-2.4, 0.3],
      [-5.6, -1.5],
      [-11, 0],
    ],
    ink,
    0.3,
  );
  pen.beginPath();
  for (let stalk = 0; stalk < 6; stalk += 1) {
    const side = stalk / 5 - 0.5;
    gouge(pen, side * 6.4, -14, 12.6 - Math.abs(side) * 2, 0.75, Math.PI / 2 - side * 0.82);
  }
  pen.fill(straw);
}

/** A full head of grain, pointing on from `x, y`: grains in pairs up its stem, one at the tip, and two whiskers. */
function drawEar(pen: Pen, x: number, y: number, angle: number, straw: string, ink: string): void {
  const along = (far: number): readonly [number, number] => [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
  const tip = along(11);
  for (const lean of [-0.24, 0.24])
    line(pen, [tip, [tip[0] + Math.cos(angle + lean) * 4.4, tip[1] + Math.sin(angle + lean) * 4.4]], ink, 0.6);
  pen.beginPath();
  gouge(pen, x, y, 12.4, 3.9, angle);
  pen.fill(ink);
  pen.beginPath();
  for (const far of [1, 3.8, 6.6]) for (const lean of [-0.6, 0.6]) gouge(pen, ...along(far), 4.2, 1.05, angle + lean);
  gouge(pen, ...along(7.4), 4.2, 1.05, angle);
  pen.fill(straw);
}

/** One bound sheaf of corn, about 34 wide and 43 high: a solid fan of stalks with the ears round its crown. */
function drawSheaf(pen: Pen, straw: string, ink: string): void {
  drawFoot(pen, straw, ink);
  blob(
    pen,
    [
      [-4.4, -15],
      [-10, -23],
      [-13, -30],
      [-7, -33],
      [0, -34],
      [7, -33],
      [13, -30],
      [10, -23],
      [4.4, -15],
    ],
    ink,
  );
  const ears = [-0.45, 0.45, -0.32, 0.32, -0.16, 0.16, 0].map((side) => {
    const lean = -Math.PI / 2 + side * 2;
    const foot = [side * 6 + Math.cos(lean) * 12.6, -18 + Math.sin(lean) * 12.6] as const;
    return { side, lean, foot };
  });
  // Every ear has its stalk, so that none floats free of the bundle.
  for (const { side, foot } of ears) line(pen, [[side * 5, -18], foot], ink, 2.4);
  pen.beginPath();
  for (let stalk = 0; stalk < 8; stalk += 1) {
    const side = stalk / 7 - 0.5;
    gouge(pen, side * 6, -17, 14.6 - (stalk % 2) * 4, 0.8, -Math.PI / 2 + side * 1.5);
  }
  pen.fill(straw);
  // The outer ears nod under their weight.
  for (const { side, lean, foot } of ears) drawEar(pen, foot[0], foot[1], lean + side * 0.7, straw, ink);
  shape(
    pen,
    [
      [-5.6, -18.4],
      [5.8, -18.8],
      [5, -14],
      [-5.4, -13.6],
    ],
    ink,
    0.25,
  );
  line(
    pen,
    [
      [-4.8, -16.8],
      [4.8, -15.6],
    ],
    straw,
    1.2,
  );
}

export const sheaves: DrawThing = (pen, look) => {
  const count = clamp(look.count, 1, PLACES.length);
  const present = PLACES.slice(0, Math.ceil(count));
  const last = present.at(-1);
  const colours = look.thread ? RIPE : STRAW;
  // The far rows are drawn first, so that the near ones stand in front of them.
  for (const place of [...present].sort((a, b) => a.row.foot - b.row.foot)) {
    const { x, row, index } = place;
    // The newest one is still being set upright.
    const grown = place === last ? count - Math.floor(count) || 1 : 1;
    const straw = colours[row.shade];
    const ink = SHADOWS[row.shade];
    pen.save();
    pen.translate(x, row.foot);
    pen.rotate((chance(index + 5) - 0.5) * 0.14);
    pen.scale(row.size * grown, row.size * grown);
    pen.sprite(
      `sheaf ${straw} ${ink}`,
      { left: -26, top: -48, width: 52, height: 52 },
      look.detail * row.size,
      (sheet) => drawSheaf(sheet, straw, ink),
    );
    pen.restore();
  }
};
