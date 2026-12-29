import { STAGE_WIDTH, type Light } from '@knowscroll/scroll-model/stage';
import { cuts, type Gouge } from '../pen/marks.js';
import { chance, series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { Bands } from './palette.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawBands } from './sky.js';
import { drawStrip } from './strip.js';

/** Warm and muted: the tissue, the wall of the vessel that runs through it, and the cells carried along. */
const TISSUE: Readonly<Record<Light, { bands: Bands; far: string; wall: string; line: string; cell: string }>> = {
  dawn: {
    bands: [
      [9999, '#C0988A'],
      [320, '#D2AD9B'],
      [240, '#DFC0AC'],
      [120, '#D2AD9B'],
    ],
    far: '#C9A293',
    wall: '#8E5F57',
    line: '#B98D80',
    cell: '#A36A5E',
  },
  day: {
    bands: [
      [9999, '#CCA596'],
      [320, '#DEBBA9'],
      [240, '#EBCFBC'],
      [120, '#DEBBA9'],
    ],
    far: '#D5B1A1',
    wall: '#9A6A60',
    line: '#C59A8C',
    cell: '#AE7466',
  },
  dusk: {
    bands: [
      [9999, '#6E4A4A'],
      [320, '#815B58'],
      [240, '#936B65'],
      [120, '#815B58'],
    ],
    far: '#775251',
    wall: '#4C3034',
    line: '#6E4A4A',
    cell: '#5E3A3B',
  },
  night: {
    bands: [
      [9999, '#412D35'],
      [320, '#4E3740'],
      [240, '#5B424A'],
      [120, '#4E3740'],
    ],
    far: '#48323A',
    wall: '#27181F',
    line: '#412D35',
    cell: '#321F27',
  },
};

/** How tall the box of the roof is. */
const ROOF = 56;

const wave = (x: number, turns: number, shift: number): number => Math.sin((x / STRIP) * TAU * turns + shift);

/** The wall of a vessel along the top or the bottom of the picture, with the fibres in it. */
function vessel(sheet: Pen, { light }: PlaceView, side: 'roof' | 'floor'): void {
  const { wall, line } = TISSUE[light];
  const down = side === 'roof' ? 1 : -1;
  // Both are drawn standing just above 0; the roof is then lifted to the top of the picture.
  const rough = (x: number): number => wave(x, 5, down) * 12 + wave(x, 13, 2) * 4;
  const far = side === 'roof' ? -ROOF - 6 : 6;
  const edge = (x: number): number => (side === 'roof' ? -ROOF : 0) + down * (34 + rough(x));
  sheet.beginPath();
  sheet.moveTo(0, far);
  for (let x = 0; x <= STRIP + 4; x += 8) sheet.lineTo(x, edge(x));
  sheet.lineTo(STRIP + 2, far);
  sheet.fill(wall);
  const next = series(down + 9);
  const fibres: Gouge[] = [];
  for (let at = 0; at < 120; at += 1) {
    const x = next() * (STRIP - 40);
    const depth = 0.2 + next() * 0.62;
    const slope = Math.atan2(edge(x + 20) - edge(x), 20);
    const base = side === 'roof' ? -ROOF : 0;
    fibres.push([x, base + (edge(x) - base) * depth, 12 + next() * 26, 1.1, slope]);
  }
  cuts(sheet, line, fibres);
}

/** Cells of the tissue far behind: soft rounds with a darker heart. */
function tissue(sheet: Pen, { light }: PlaceView): void {
  const { far, line } = TISSUE[light];
  const next = series(71);
  for (let at = 0; at < 46; at += 1) {
    const x = 40 + next() * (STRIP - 80);
    const y = -40 - next() * 330;
    const size = 14 + next() * 22;
    sheet.beginPath();
    sheet.ellipse(x, y, size, size * (0.66 + next() * 0.2), next() * 3, 0, TAU);
    sheet.stroke(far, 3);
    sheet.beginPath();
    sheet.ellipse(x + size * 0.14, y, size * 0.26, size * 0.2, next() * 3, 0, TAU);
    sheet.fill(line);
  }
}

/** Red cells tumbling along near the walls, never across the middle. */
function carried(pen: Pen, { light, time, pan, above }: PlaceView): void {
  const { cell, line } = TISSUE[light];
  for (let at = 0; at < 14; at += 1) {
    const low = at % 2 === 0;
    const x = ((((chance(at) * 480 + time * (14 + chance(at + 2) * 16) - pan * 0.3) % 480) + 480) % 480) - 34;
    const drift = Math.sin(time * 1.3 + at) * 5;
    const y = low ? -52 - chance(at + 5) * 34 + drift : -above + 56 + chance(at + 5) * 40 + drift;
    const size = 8 + chance(at + 9) * 6;
    pen.save();
    pen.translate(x, y);
    pen.rotate(chance(at + 13) * 3 + time * (chance(at) - 0.5));
    pen.beginPath();
    pen.ellipse(0, 0, size, size * 0.64, 0, 0, TAU);
    pen.fill(cell);
    pen.beginPath();
    pen.ellipse(0, 0, size * 0.48, size * 0.24, 0, 0, TAU);
    pen.fill(line);
    pen.restore();
  }
}

/** Inside a body: a vessel seen from within, tissue beyond it and cells drifting by. */
export const body: PlaceArt = {
  back: (pen, view) => {
    drawBands(pen, `body ${view.light}`, TISSUE[view.light].bands);
    pen.glow(STAGE_WIDTH / 2, -196, 230, [233, 190, 170], view.light === 'night' ? 0.1 : 0.22);
  },
  scenery: (pen, view) => {
    const { light, pan, above } = view;
    drawStrip(pen, { key: `body tissue ${light}`, top: -410 }, pan * 0.15, (sheet) => tissue(sheet, view));
    carried(pen, view);
    drawStrip(pen, { key: `body floor ${light}`, top: -56 }, pan * 0.45, (sheet) => vessel(sheet, view, 'floor'));
    pen.save();
    pen.translate(0, -above + ROOF);
    drawStrip(pen, { key: `body roof ${light}`, top: -ROOF - 10 }, pan * 0.45, (sheet) => vessel(sheet, view, 'roof'));
    pen.restore();
  },
  ground: 'none',
};
