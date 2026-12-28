import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { cuts, dot, gouge } from '../pen/marks.js';
import { seedOf, series } from '../pen/numbers.js';
import { PAST_EDGE, paintAcross } from '../pen/paint-across.js';
import type { Pen } from '../pen/pen.js';
import type { Bands, Palette } from './palette.js';

/** The part of the sky with anything in it. It is one sprite, so a frame copies it; on a taller screen its own colour goes on above. */
const TOP = 700;

const DISC = '#F7EBCB';

/** Low on the right, where few things stand and no label does. */
function drawSun(pen: Pen): void {
  dot(pen, 292, -96, 31, DISC);
  cuts(pen, '#EBD8AC', [
    [268, -84, 26, 1],
    [276, -76, 34, 1.2],
    [272, -92, 14, 0.7],
  ]);
}
/** A crescent, open to the left: the edge of one circle and, back again, of another. It hangs above the place of a big number. */
function drawMoon(pen: Pen): void {
  pen.beginPath();
  pen.arc(352, -322, 17, -2, 2);
  pen.arc(341, -322, 16, 1.324, -1.324, true);
  pen.fill(DISC);
}

/** Bands of wash carved into each other: each has cuts above its edge, and cuts of the band before it below. */
export function drawSky(pen: Pen, name: string, bands: Bands, disc: Palette['disc'] = null): void {
  const [highest] = bands;
  if (highest !== undefined) paintAcross(pen, highest[1], -2 * TOP, TOP + 1);
  pen.sprite(
    `sky ${name}`,
    { left: -PAST_EDGE, top: -TOP, width: STAGE_WIDTH + 2 * PAST_EDGE, height: TOP + 2 },
    1,
    (sheet) => {
      const next = series(seedOf(name));
      bands.forEach(([from, colour], index) => {
        if (index === 0) {
          paintAcross(sheet, colour, -TOP, TOP + 2);
          return;
        }
        const edge = (x: number): number =>
          -from + Math.sin(x * 0.016 + index * 2) * 5 + Math.sin(x * 0.041 + index) * 2.4;
        sheet.beginPath();
        sheet.moveTo(-8, 2);
        for (let x = -8; x <= STAGE_WIDTH + 4; x += 8) sheet.lineTo(x, edge(x));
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
      if (disc === 'sun') drawSun(sheet);
      if (disc !== 'moon') return;
      for (let star = 0; star < 64; star += 1) {
        dot(sheet, next() * STAGE_WIDTH, -130 - next() * (TOP - 150), 0.5 + next() * next() * 1.1, '#CBD3D6');
      }
      drawMoon(sheet);
    },
  );
}
