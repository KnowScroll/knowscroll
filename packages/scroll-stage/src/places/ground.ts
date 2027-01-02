import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { dot, gouge } from '../pen/marks.js';
import { series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { GROUND } from './palette.js';

/** A strip of land this long repeats without a seam. */
export const STRIP = 824;

/** Copies a strip often enough to fill the picture, moved along by `pan`. */
export function roll(pan: number, draw: (x: number) => void): void {
  for (let x = -(((pan % STRIP) + STRIP) % STRIP); x < STAGE_WIDTH; x += STRIP) draw(x);
}

export interface Hills {
  readonly height: number;
  readonly swing: number;
  readonly colour: string;
  readonly cut: string;
  readonly seed: number;
}

const hillAt = (x: number, { height, swing, seed }: Hills): number =>
  height +
  swing *
    (0.55 * Math.sin((x / STRIP) * TAU * 2 + seed) +
      0.3 * Math.sin((x / STRIP) * TAU * 5 + seed * 2.1) +
      0.15 * Math.sin((x / STRIP) * TAU * 11 + seed * 3));

function paintHills(sheet: Pen, hills: Hills): void {
  const { height, colour, cut, seed } = hills;
  sheet.beginPath();
  sheet.moveTo(0, 6);
  for (let x = 0; x <= STRIP + 4; x += 6) sheet.lineTo(x, -hillAt(x, hills));
  sheet.lineTo(STRIP + 2, 6);
  sheet.fill(colour);
  const next = series(Math.round(seed * 99));
  sheet.beginPath();
  for (let index = 0; index < 210; index += 1) {
    const depth = next();
    const x = next() * STRIP;
    const slope = (hillAt(x + 6, hills) - hillAt(x - 6, hills)) / 12;
    const y = -hillAt(x, hills) + 4 + depth * height * 0.95;
    gouge(sheet, x, y, 10 + next() * 30, 0.75 * (1 - depth * 0.5), -slope * (1 - depth) + 0.04);
  }
  sheet.fill(cut);
  for (let index = 0; index < 26; index += 1) {
    const x = next() * STRIP;
    const y = -hillAt(x, hills);
    dot(sheet, x, y - 1.5, 2 + next() * 3, colour);
    dot(sheet, x + 3.5, y - 1, 1.6 + next() * 2, colour);
  }
}

/** A row of hills with bushes on it. Give rows behind each other a smaller share of `pan`: far things go by more slowly. */
export function drawHills(pen: Pen, hills: Hills, pan: number): void {
  const { height, swing, colour, seed } = hills;
  const area = { left: 0, top: -(height + swing + 26), width: STRIP + 2, height: height + swing + 34 };
  roll(pan, (left) => {
    pen.save();
    pen.translate(left, 0);
    pen.sprite(`hills ${height} ${colour} ${seed}`, area, 1, (sheet) => paintHills(sheet, hills));
    pen.restore();
  });
}

/** What the ground is like where it meets the picture: grass, or a bare edge for streets, floors and ice. */
export type GroundEdge = 'grass' | 'bare';

function paintGround(sheet: Pen, edge: GroundEdge, cut: string): void {
  const next = series(8);
  const rough = edge === 'grass' ? 1 : 0.2;
  sheet.beginPath();
  sheet.moveTo(0, 12);
  for (let x = 0; x <= STRIP + 4; x += 5) {
    const wave = Math.sin((x / STRIP) * TAU * 9) * 0.9 + Math.sin((x / STRIP) * TAU * 31) * 0.4;
    sheet.lineTo(x, -0.6 + wave * rough);
  }
  sheet.lineTo(STRIP + 2, 12);
  sheet.fill(GROUND);
  sheet.beginPath();
  sheet.rect(0, 2, STRIP + 2, 40);
  sheet.fill(GROUND);
  if (edge === 'grass') {
    sheet.beginPath();
    for (let index = 0; index < 150; index += 1) {
      const x = next() * STRIP;
      const blades = Math.floor(2 + next() * 3);
      for (let blade = 0; blade < blades; blade += 1) {
        const length = 4 + next() * 8 * (next() > 0.8 ? 1.6 : 1);
        gouge(sheet, x + blade * 1.6, 2, length, 0.8, -Math.PI / 2 + (blade - blades / 2) * 0.28);
      }
    }
    sheet.fill(GROUND);
  }
  sheet.beginPath();
  for (let index = 0; index < 120; index += 1) {
    const depth = next();
    const x = next() * STRIP;
    gouge(sheet, x, 3 + depth * depth * 24, 8 + next() * 30, 0.75 * (1 - depth * 0.75), (next() - 0.5) * 0.06);
  }
  sheet.fill(cut);
}

/**
 * The ground: solid ink with a carved edge, on which everything stands and under which the words slide. It is drawn last, so that
 * nothing ever hangs below it.
 */
export function drawGround(pen: Pen, edge: GroundEdge, cut: string, pan: number): void {
  roll(pan, (left) => {
    pen.save();
    pen.translate(left, 0);
    pen.sprite(`ground ${edge} ${cut}`, { left: 0, top: -22, width: STRIP + 2, height: 64 }, 1, (sheet) =>
      paintGround(sheet, edge, cut),
    );
    pen.restore();
  });
}
