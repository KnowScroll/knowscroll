import { LAND, STAGE_WIDTH, type MapFrame, type MapSpot } from '@knowscroll/scroll-model/stage';
import { cuts, curve, dot, gouge, type Spot } from '../pen/marks.js';
import { series, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { MapColours } from './colours.js';

type Land = MapFrame['land'];

/** The map is painted larger than the picture, because the picture moves over it. */
const SHEET = { left: LAND.left, top: LAND.top, width: LAND.right - LAND.left, height: LAND.bottom - LAND.top };
const RIGHT = SHEET.left + SHEET.width;
const BOTTOM = SHEET.top + SHEET.height;
/** The coast wanders by this much around its line. */
const wander = (along: number): number =>
  9 * Math.sin(along * 0.031) + 6 * Math.sin(along * 0.083 + 2) + 3 * Math.sin(along * 0.21);
const COAST = { west: 74, east: STAGE_WIDTH - 74, north: -290, south: -78 };
const ISLAND = { x: STAGE_WIDTH / 2, y: -190, rx: 158, ry: 122 };

/** Whether a spot is dry. A town that lies in the sea gets an island of its own. */
export function isDry(land: Land, { x, y }: MapSpot): boolean {
  switch (land) {
    case 'inland':
      return true;
    case 'open-sea':
      return false;
    case 'island':
      return Math.hypot((x - ISLAND.x) / ISLAND.rx, (y - ISLAND.y) / ISLAND.ry) < 0.92;
    case 'coast-west':
      return x > COAST.west + wander(y) + 8;
    case 'coast-east':
      return x < COAST.east + wander(y) - 8;
    case 'coast-north':
      return y > COAST.north + wander(x) + 10;
    case 'coast-south':
      return y < COAST.south + wander(x) - 10;
  }
}

/** What lies at the upper edge of the land, all along it or nearly: dry ground or sea. */
export function groundOf(land: Land, { land: dry, sea }: MapColours): string {
  switch (land) {
    case 'inland':
    case 'coast-west':
    case 'coast-east':
    case 'coast-south':
      return dry;
    case 'coast-north':
    case 'open-sea':
    case 'island':
      return sea;
  }
}

/** The outline of the dry land, or nothing where there is only sea. */
function coastline(land: Land): readonly Spot[] {
  const down = Array.from({ length: 34 }, (_, index) => SHEET.top + (index * SHEET.height) / 33);
  const across = Array.from({ length: 30 }, (_, index) => SHEET.left + (index * SHEET.width) / 29);
  switch (land) {
    case 'inland':
      return [
        [SHEET.left, SHEET.top],
        [RIGHT, SHEET.top],
        [RIGHT, BOTTOM],
        [SHEET.left, BOTTOM],
      ];
    case 'open-sea':
      return [];
    case 'island':
      return Array.from({ length: 60 }, (_, index): Spot => {
        const angle = (index / 60) * TAU;
        const reach = 1 + 0.07 * Math.sin(angle * 3 + 1) + 0.05 * Math.sin(angle * 7) + 0.02 * Math.sin(angle * 17);
        return [ISLAND.x + Math.cos(angle) * ISLAND.rx * reach, ISLAND.y + Math.sin(angle) * ISLAND.ry * reach];
      });
    case 'coast-west':
      return [...down.map((y): Spot => [COAST.west + wander(y), y]), [RIGHT, BOTTOM], [RIGHT, SHEET.top]];
    case 'coast-east':
      return [...down.map((y): Spot => [COAST.east + wander(y), y]), [SHEET.left, BOTTOM], [SHEET.left, SHEET.top]];
    case 'coast-north':
      return [...across.map((x): Spot => [x, COAST.north + wander(x)]), [RIGHT, BOTTOM], [SHEET.left, BOTTOM]];
    case 'coast-south':
      return [...across.map((x): Spot => [x, COAST.south + wander(x)]), [RIGHT, SHEET.top], [SHEET.left, SHEET.top]];
  }
}

const trace = (pen: Pen, spots: readonly Spot[]): void => {
  pen.beginPath();
  spots.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.closePath();
};

/** Long cuts that follow the lie of the land; they are finer towards the top, where it is further away. */
function furrows(pen: Pen, colour: string, count: number, seed: number, weight: number): void {
  const next = series(seed);
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const depth = next() ** 0.8;
    const x = SHEET.left + next() * SHEET.width;
    const y = SHEET.top + 200 + depth * (SHEET.height - 200);
    gouge(
      pen,
      x,
      y,
      (11 + next() * 28) * (0.5 + depth * 0.8),
      weight * (0.5 + depth * 0.7),
      Math.sin(x * 0.018 + y * 0.03) * 0.24,
    );
  }
  pen.fill(colour);
}

const RIVER: readonly Spot[] = [
  [118, -420],
  [140, -330],
  [126, -268],
  [160, -226],
  [150, -190],
  [206, -150],
  [176, -112],
  [110, -96],
  [60, -62],
  [-90, -40],
];

function drawRiver(pen: Pen, { river, bank }: MapColours): void {
  curve(pen, RIVER, false);
  pen.stroke(bank, 5.4);
  curve(pen, RIVER, false);
  pen.stroke(river, 3.2);
}

function drawWoods(pen: Pen, colour: string): void {
  const next = series(33);
  for (let index = 0; index < 90; index += 1) {
    const x = SHEET.left + next() * SHEET.width;
    const y = -400 + next() ** 0.8 * 400;
    const size = 0.5 + (y + 400) / 400;
    dot(pen, x, y, 1.6 * size + next(), colour);
    dot(pen, x + 2.6 * size, y + 0.4, 1.4 * size, colour);
  }
}

const waves = (pen: Pen, colour: string): void => {
  const next = series(5);
  cuts(
    pen,
    colour,
    Array.from(
      { length: 190 },
      () => [SHEET.left + next() * SHEET.width, SHEET.top + 190 + next() * 460, 10 + next() * 22, 0.9, 0.02] as const,
    ),
  );
};

/** The land without anything that people built on it. It never changes, so it is drawn once. */
export function drawLand(pen: Pen, land: Land, light: string, colours: MapColours): void {
  pen.sprite(`land ${land} ${light}`, SHEET, 1.1, (sheet) => {
    sheet.beginPath();
    sheet.rect(SHEET.left, SHEET.top, SHEET.width, SHEET.height);
    sheet.fill(land === 'inland' ? colours.land : colours.sea);
    if (land !== 'inland') waves(sheet, colours.wave);
    const coast = coastline(land);
    if (coast.length === 0) return;
    sheet.save();
    trace(sheet, coast);
    sheet.fill(colours.land);
    trace(sheet, coast);
    sheet.clip();
    furrows(sheet, colours.ridge, 560, 21, 0.75);
    furrows(sheet, colours.furrow, 440, 22, 1);
    if (land !== 'island') drawRiver(sheet, colours);
    drawWoods(sheet, colours.wood);
    sheet.restore();
    if (land === 'inland') return;
    trace(sheet, coast);
    sheet.stroke(colours.bank, 2.2);
  });
}

/** A small island under a place that lies in the sea. */
export function drawIslet(pen: Pen, { x, y }: MapSpot, scale: number, colours: MapColours): void {
  const spots = Array.from({ length: 22 }, (_, index): Spot => {
    const angle = (index / 22) * TAU;
    const reach = 1 + 0.12 * Math.sin(angle * 3 + x) + 0.07 * Math.sin(angle * 5 + y);
    return [x + Math.cos(angle) * 40 * scale * reach, y - 2 + Math.sin(angle) * 17 * scale * reach];
  });
  curve(pen, spots);
  pen.fill(colours.land);
  curve(pen, spots);
  pen.stroke(colours.bank, 1.8);
}
