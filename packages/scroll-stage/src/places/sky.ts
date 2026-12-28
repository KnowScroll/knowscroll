import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { dot, gouge } from '../pen/marks.js';
import { seedOf, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Bands } from './palette.js';

/** The tallest sky a cover needs. The whole sky is one sprite, so a frame copies it and paints nothing. */
const TOP = 700;

/** Bands of wash carved into each other: each has cuts above its edge, and cuts of the band before it below. */
export function drawSky(pen: Pen, name: string, bands: Bands, stars = false): void {
  pen.sprite(`sky ${name}`, { left: 0, top: -TOP, width: STAGE_WIDTH, height: TOP + 2 }, 1, (sheet) => {
    const next = series(seedOf(name));
    bands.forEach(([from, colour], index) => {
      if (index === 0) {
        sheet.beginPath();
        sheet.rect(0, -TOP, STAGE_WIDTH, TOP + 2);
        sheet.fill(colour);
        return;
      }
      const edge = (x: number): number =>
        -from + Math.sin(x * 0.016 + index * 2) * 5 + Math.sin(x * 0.041 + index) * 2.4;
      sheet.beginPath();
      sheet.moveTo(0, 2);
      for (let x = 0; x <= STAGE_WIDTH + 4; x += 8) sheet.lineTo(x, edge(x));
      sheet.lineTo(STAGE_WIDTH + 4, 2);
      sheet.fill(colour);
      sheet.beginPath();
      for (let cut = 0; cut < 62; cut += 1) {
        const depth = next();
        const x = next() * 460 - 40;
        const length = 18 + next() * 52 * (1 - depth * 0.5);
        gouge(sheet, x, edge(x) - 2 - depth * depth * 34, length, (1 - depth * 0.7) * 1.7, (next() - 0.5) * 0.05);
      }
      sheet.fill(colour);
      sheet.beginPath();
      for (let cut = 0; cut < 34; cut += 1) {
        const depth = next();
        const x = next() * 460 - 40;
        const length = 14 + next() * 40 * (1 - depth * 0.4);
        gouge(sheet, x, edge(x) + 3 + depth * depth * 24, length, (1 - depth * 0.7) * 1.4, (next() - 0.5) * 0.05);
      }
      sheet.fill(bands[index - 1]?.[1] ?? colour);
    });
    if (!stars) return;
    for (let star = 0; star < 64; star += 1) {
      dot(sheet, next() * STAGE_WIDTH, -130 - next() * (TOP - 150), 0.5 + next() * next() * 1.1, '#CBD3D6');
    }
  });
}
