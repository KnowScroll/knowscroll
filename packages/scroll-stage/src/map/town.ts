import type { MapFrame, MapState } from '@knowscroll/scroll-model/stage';
import { smoke } from '../pen/marks.js';
import { chance, clamp, series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { EMBER_RGB, INK, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import { block, hut, keep, mast, peak, stack, tent } from './buildings.js';
import type { MapColours } from './colours.js';

type Town = MapFrame['places'][number];
type Look = Town['as'];

/** How large each kind of place is: half its width and depth, its houses, and the chimneys it has when it smokes. */
const SIZES: Readonly<
  Record<
    Look,
    {
      readonly rx: number;
      readonly ry: number;
      readonly huts: number;
      readonly stacks: number;
      readonly blocks: number;
    }
  >
> = {
  city: { rx: 42, ry: 18, huts: 70, stacks: 14, blocks: 9 },
  mills: { rx: 40, ry: 17, huts: 50, stacks: 26, blocks: 7 },
  town: { rx: 29, ry: 12, huts: 34, stacks: 9, blocks: 0 },
  port: { rx: 29, ry: 11, huts: 28, stacks: 7, blocks: 0 },
  village: { rx: 17, ry: 7, huts: 10, stacks: 3, blocks: 0 },
  castle: { rx: 24, ry: 9, huts: 9, stacks: 0, blocks: 0 },
  camp: { rx: 24, ry: 9, huts: 0, stacks: 0, blocks: 0 },
  island: { rx: 20, ry: 8, huts: 5, stacks: 0, blocks: 0 },
  lighthouse: { rx: 14, ry: 6, huts: 2, stacks: 0, blocks: 0 },
  mountain: { rx: 26, ry: 8, huts: 0, stacks: 0, blocks: 0 },
};

/** How much of one state there is while the place goes from one to another. */
const amount = ({ from, to, share }: Town['state'], state: MapState): number =>
  (from === state ? 1 - share : 0) + (to === state ? share : 0);

/** Points spread evenly over a town, the far ones first, so that near houses stand before far ones. */
const spread = (count: number, rx: number, ry: number, turn: number) =>
  Array.from({ length: count }, (_, index) => {
    const reach = Math.sqrt((index + 0.5) / count);
    return {
      x: Math.cos(index * 2.39996 + turn) * reach * rx,
      y: Math.sin(index * 2.39996 + turn) * reach * ry,
      order: index,
    };
  }).sort((one, other) => one.y - other.y);

function drawHouses(pen: Pen, { as, seed }: Town, colours: MapColours): void {
  const { rx, ry, huts } = SIZES[as];
  if (huts === 0) return;
  pen.sprite(
    `houses ${as} ${String(seed)} ${colours.house} ${colours.land}`,
    { left: -rx - 8, top: -ry - 14, width: rx * 2 + 16, height: ry * 2 + 22 },
    1.8,
    (sheet) => {
      const next = series(seed * 41);
      Array.from({ length: huts }, () => {
        const angle = next() * TAU;
        const reach = Math.sqrt(next());
        return [Math.cos(angle) * rx * reach, Math.sin(angle) * ry * reach + 2, 0.95 + next() * 0.45] as const;
      })
        .sort((one, other) => one[1] - other[1])
        .forEach(([x, y, size]) => hut(sheet, x, y, size, colours.house, colours.roof));
    },
  );
}

/** How tall the ships of a port are, one after the other. */
const MASTS = [21, 25, 19] as const;

function drawLandmark(pen: Pen, { as, ships }: Town, lit: number, colours: MapColours): void {
  switch (as) {
    case 'castle':
      return keep(pen, 0, 2, colours);
    case 'mountain':
      peak(pen, -14, 3, 0.62, colours);
      peak(pen, 17, 4, 0.5, colours);
      return peak(pen, 2, 6, 1, colours);
    case 'port':
      ships.forEach(({ x, y }, index) => {
        mast(pen, x, y, MASTS[index % MASTS.length] ?? MASTS[0], colours);
      });
      return;
    case 'camp':
      for (const { x, y } of spread(9, 25, 9, 0.6)) tent(pen, x, y + 3, 1, colours);
      return;
    case 'lighthouse':
      pen.beginPath();
      pen.moveTo(-3.6, 2);
      pen.lineTo(-2.2, -25);
      pen.lineTo(2.2, -25);
      pen.lineTo(3.6, 2);
      pen.fill(INK);
      pen.beginPath();
      pen.rect(-2.6, -30, 5.2, 5);
      pen.fill(lit > 0.5 ? YELLOW : colours.house);
      pen.beginPath();
      pen.moveTo(-3.8, -30);
      pen.lineTo(0, -34);
      pen.lineTo(3.8, -30);
      pen.fill(INK);
      return;
    case 'city':
    case 'mills':
    case 'town':
    case 'village':
    case 'island':
      return;
  }
}

function drawStacks(pen: Pen, town: Town, smoking: number, time: number, colours: MapColours): void {
  const { rx, ry, stacks } = SIZES[town.as];
  const always = town.as === 'mills' ? 1 : 0;
  const grown = Math.max(always, smoking);
  if (grown <= 0 || stacks === 0) return;
  const chimneys = spread(stacks, rx * 0.86, ry * 0.8, town.seed).map((spot) => {
    const come = always === 1 ? 1 : clamp((smoking - (spot.order / stacks) * 0.6) * 3);
    const lit = smoking > 0.25 + (spot.order / stacks) * 0.6;
    return { ...spot, lit, height: (16 + chance(spot.order + town.seed * 9) * 9) * come };
  });
  for (const { x, y, height, lit } of chimneys) if (height > 1) stack(pen, x, y, height, lit);
  for (const { x, y, height, lit, order } of chimneys) {
    if (!lit) continue;
    const plume = {
      x,
      y: y - height - 1,
      puffs: 2,
      size: 3.4,
      rise: 24,
      wind: 14,
      seed: order + town.seed * 10,
      speed: 0.12,
    };
    smoke(pen, plume, time, colours.smoke, 0.7);
  }
}

/** Windows light up: great blocks in a city, single panes in a small place. */
function drawLights(pen: Pen, town: Town, lit: number, colours: MapColours): void {
  const { rx, ry, blocks, huts } = SIZES[town.as];
  const light = town.thread ? YELLOW : '#E3BE57';
  if (lit > 0.02) pen.glow(0, -4, rx * 1.6, YELLOW_RGB, lit * (town.thread ? 0.34 : 0.14));
  if (blocks > 0 && (lit > 0.02 || town.as === 'city')) {
    for (const { x, y, order } of spread(blocks, rx * 0.8, ry * 0.8, town.seed)) {
      const height = (17 + chance(order + town.seed) * 16) * (town.as === 'city' ? 1 : clamp(lit * 1.6 - order * 0.06));
      if (height > 2)
        block(
          pen,
          { x, y: y + 4, half: 8 + chance(order * 3) * 2.4, height, seed: order + town.seed },
          lit,
          colours.house,
          light,
        );
    }
    return;
  }
  if (lit <= 0.02) return;
  pen.beginPath();
  for (const { x, y, order } of spread(Math.max(6, Math.round(huts / 2)), rx * 0.9, ry * 0.9, 1))
    if (chance(order) < lit) pen.rect(x - 1, y - 2, 2, 2.2);
  pen.fill(light);
}

function drawFire(pen: Pen, town: Town, burning: number, time: number): void {
  if (burning <= 0.02) return;
  const { rx, ry } = SIZES[town.as];
  pen.glow(0, -8, rx * 1.9, EMBER_RGB, burning * 0.5);
  for (const { x, y, order } of spread(9, rx * 0.8, ry * 0.8, 2)) {
    const height = burning * (11 + chance(order) * 10 + Math.sin(time * 7 + order * 2) * 2.4);
    pen.beginPath();
    pen.moveTo(x - 4, y + 2);
    pen.quadraticCurveTo(x - 5, y - height * 0.5, x + Math.sin(time * 5 + order) * 1.6, y - height);
    pen.quadraticCurveTo(x + 5, y - height * 0.5, x + 4, y + 2);
    pen.fill(order % 2 === 0 ? '#E8832E' : '#FFB02E');
  }
  smoke(
    pen,
    { x: 0, y: -14, puffs: 6, size: 8, rise: 70, wind: 34, seed: town.seed, speed: 0.12 },
    time,
    '#4A443A',
    0.7 * burning,
  );
}

/** One place on the map with everything that happens to it. The pen stands at its foot. */
export function drawTown(pen: Pen, town: Town, time: number, colours: MapColours): void {
  const lit = amount(town.state, 'lit');
  const gone = amount(town.state, 'gone');
  pen.save();
  pen.fade(1 - gone * 0.8);
  if (town.thread) pen.glow(0, -2, 70, YELLOW_RGB, 0.18);
  drawHouses(pen, town, colours);
  drawLandmark(pen, town, lit, colours);
  drawStacks(pen, town, amount(town.state, 'smoking'), time, colours);
  drawLights(pen, town, lit, colours);
  drawFire(pen, town, amount(town.state, 'burning'), time);
  pen.restore();
}
