import { box, cuts, shape, type Gouge, type Spot } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { fillRidge, heightAt, type Ridge } from './ridge.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

/** The white of snow in each light. */
const SNOW = { dawn: '#E4E2D2', day: '#FBF6E8', dusk: '#AFB0A3', night: '#33414F' } as const;

const WALL: Ridge = [
  [0, 46],
  [38, 50],
  [44, 88],
  [66, 92],
  [72, 70],
  [118, 76],
  [130, 36],
  [230, 30],
  [262, 108],
  [274, 70],
  [296, 124],
  [318, 66],
  [352, 58],
  [360, 26],
  [520, 30],
  [528, 62],
  [612, 66],
  [618, 92],
  [640, 86],
  [652, 42],
  [760, 34],
  [824, 46],
];

/** Cliffs and spires of old ice far off. */
function glacier(sheet: Pen, { light, palette }: PlaceView): void {
  fillRidge(sheet, WALL, palette.far);
  const next = series(61);
  const faces: Gouge[] = [];
  for (let x = 8; x < STRIP - 8; x += 9) {
    const top = heightAt(WALL, x);
    if (top < 34) continue;
    faces.push([x, -top + 4 + next() * 6, top * (0.25 + next() * 0.45), 1 + next() * 1.4, Math.PI / 2 + 0.04]);
  }
  cuts(sheet, SNOW[light], faces);
}

/** A slab of the pack pushed up on edge. */
function slab(sheet: Pen, x: number, size: number, colour: string, shine: string): void {
  const spots: Spot[] = [
    [x - size, 0],
    [x - size * 0.45, -size * 0.62],
    [x + size * 0.1, -size],
    [x + size * 0.45, -size * 0.3],
    [x + size * 1.1, 0],
  ];
  shape(sheet, spots, colour, 0.5, Math.round(x));
  cuts(sheet, shine, [
    [x - size * 0.45, -size * 0.6, size * 0.68, 1.2, -0.62],
    [x + size * 0.1, -size * 0.94, size * 0.7, 0.8, 1.15],
  ]);
}

/** The flat ice: white, cracked, with slabs heaved up here and there. */
function floe(sheet: Pen, { light, palette }: PlaceView): void {
  const snow = SNOW[light];
  const next = series(83);
  for (let x = 40; x < STRIP - 40; x += 70 + next() * 150) slab(sheet, x, 12 + next() * 18, palette.middle, snow);
  box(sheet, 0, -19, STRIP + 2, 24, snow, 0.9);
  const cracks: Gouge[] = [];
  for (let x = 20; x < STRIP - 60; x += 38 + next() * 50) {
    let at: Spot = [x, -1];
    for (let leg = 0; leg < 3; leg += 1) {
      const angle = -0.5 + (leg % 2) * 0.62 - next() * 0.2;
      const length = 9 + next() * 12;
      cracks.push([at[0], at[1], length + 1, 0.8, angle]);
      at = [at[0] + Math.cos(angle) * length, at[1] + Math.sin(angle) * length];
    }
  }
  for (let at = 0; at < 60; at += 1) cracks.push([next() * (STRIP - 40), -17 + next() * 14, 10 + next() * 26, 0.6]);
  cuts(sheet, palette.farCut === snow ? palette.middle : palette.far, cracks);
}

/** The ice: white to the edge of sight, with the broken wall of a glacier behind. */
export const ice: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `ice glacier ${light}`, top: -130 }, pan * 0.08, (sheet) => glacier(sheet, view));
    drawStrip(pen, { key: `ice floe ${light}`, top: -44 }, pan * 0.4, (sheet) => floe(sheet, view));
  },
  ground: 'bare',
};
