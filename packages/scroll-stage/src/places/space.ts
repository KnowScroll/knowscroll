import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { cuts, dot, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawBands } from './sky.js';
import type { Bands } from './palette.js';

/** Never quite black, and palest where things hang, so that a dark thing still stands out against it. */
const DEEP: Readonly<Record<PlaceView['light'], Bands>> = {
  dawn: [
    [9999, '#1D273A'],
    [350, '#2C3A53'],
    [270, '#43536E'],
    [130, '#34425B'],
    [66, '#283449'],
  ],
  day: [
    [9999, '#222E45'],
    [350, '#33435F'],
    [270, '#4C5E7C'],
    [130, '#3C4C68'],
    [66, '#2E3C55'],
  ],
  dusk: [
    [9999, '#181F30'],
    [350, '#262F45'],
    [270, '#3A4660'],
    [130, '#2C374D'],
    [66, '#222B3D'],
  ],
  night: [
    [9999, '#101625'],
    [350, '#1B2337'],
    [270, '#2C3750'],
    [130, '#212B40'],
    [66, '#192132'],
  ],
};
/** The world below: its sea, the land on it, and the thin bright air around it. */
const WORLD = {
  dawn: { sea: '#6E8290', land: '#97977F', air: '#C9CBB6' },
  day: { sea: '#71868C', land: '#A2977F', air: '#D8E0D6' },
  dusk: { sea: '#3E4E5A', land: '#57584E', air: '#B9A98C' },
  night: { sea: '#131A24', land: '#1F2731', air: '#4F6272' },
} as const;

/** Stars over the whole sky, thick along one slanting band. */
function stars(pen: Pen, { light, time, above }: PlaceView): void {
  pen.sprite(`space stars ${light}`, { left: 0, top: -700, width: STAGE_WIDTH, height: 702 }, 1, (sheet) => {
    const next = series(404);
    for (let star = 0; star < 190; star += 1)
      dot(sheet, next() * STAGE_WIDTH, -next() * 690, 0.4 + next() * next() * 1.3, '#CBD3D6');
    for (let grain = 0; grain < 420; grain += 1) {
      const x = next() * STAGE_WIDTH;
      const spread = (next() - 0.5) * (next() * 120);
      dot(sheet, x, -470 + x * 0.55 + spread, 0.35 + next() * 0.45, '#97A6B8');
    }
  });
  for (let star = 0; star < 9; star += 1) {
    const x = 14 + chance(star) * (STAGE_WIDTH - 28);
    const y = -40 - chance(star + 20) * (above - 70);
    const flare = 2.6 + Math.max(0, Math.sin(time * (0.8 + chance(star + 3)) + star * 2)) * 3.4;
    cuts(pen, '#E8EEF2', [
      [x - flare, y, flare * 2, 0.7],
      [x, y - flare, flare * 2, 0.7, Math.PI / 2],
    ]);
  }
}

/** The curve of a world far below. */
function world(pen: Pen, { light, time, pan, sky }: PlaceView): void {
  if (!sky.world) return;
  const { sea, land, air } = WORLD[light];
  const centre = { x: STAGE_WIDTH / 2, y: 646 };
  const radius = 690;
  pen.glow(centre.x, -18, 260, [126, 160, 184], light === 'night' ? 0.14 : 0.24);
  dot(pen, centre.x, centre.y, radius + 3.4, air);
  dot(pen, centre.x, centre.y, radius, sea);
  const coast: Gouge[] = [];
  for (let at = 0; at < 26; at += 1) {
    const x = ((((chance(at) * 560 - time * 2.4 - pan * 0.2) % 560) + 560) % 560) - 74;
    const rise = Math.sqrt(Math.max(0, radius * radius - (x - centre.x) ** 2));
    const y = centre.y - rise + 9 + chance(at + 50) * 30;
    coast.push([x, y, 20 + chance(at + 90) * 60, 2 + chance(at + 130) * 5, (x - centre.x) / radius]);
  }
  cuts(pen, land, coast);
  if (light !== 'night') return;
  for (let town = 0; town < 40; town += 1) {
    const x = ((((chance(town + 7) * 560 - time * 2.4 - pan * 0.2) % 560) + 560) % 560) - 74;
    const rise = Math.sqrt(Math.max(0, radius * radius - (x - centre.x) ** 2));
    dot(pen, x, centre.y - rise + 6 + chance(town + 70) * 28, 0.9, '#D6CDB2');
  }
}

/** Space: stars, the band of the galaxy, and the edge of a world underneath. */
export const space: PlaceArt = {
  back: (pen, view) => {
    drawBands(pen, `space ${view.light}`, DEEP[view.light]);
    stars(pen, view);
  },
  scenery: world,
  ground: 'none',
};
