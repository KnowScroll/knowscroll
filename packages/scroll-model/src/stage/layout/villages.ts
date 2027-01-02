import type { MapSpot } from './frame.js';
import { STAGE_WIDTH } from './measure.js';

const AREA = { x: STAGE_WIDTH / 2, y: -186, rx: 184, ry: 140 };
/** Room that a town and the name under it keep to themselves. */
const TOWN = { x: 46, above: 24, below: 40 };
/** The golden angle spreads any number of points evenly, without rows. */
const TURN = 2.39996;

const free = (x: number, y: number, towns: readonly MapSpot[]): boolean =>
  towns.every((town) => Math.abs(x - town.x) > TOWN.x || y < town.y - TOWN.above || y > town.y + TOWN.below);

/** Scatters exactly `count` villages over the dry land, between the towns. The first ones lie nearest to the middle. */
export function layVillages(
  count: number,
  towns: readonly MapSpot[],
  isDry: (spot: MapSpot) => boolean,
): readonly MapSpot[] {
  if (count <= 0) return [];
  for (let tried = Math.ceil(count * 1.2); tried < count * 40; tried = Math.ceil(tried * 1.25)) {
    const spots: MapSpot[] = [];
    for (let index = 0; index < tried; index += 1) {
      const reach = Math.sqrt((index + 0.5) / tried);
      const lean = Math.sin(index * 12.9) * 2.2;
      const x = AREA.x + Math.cos(index * TURN) * reach * AREA.rx + lean;
      const y = AREA.y + Math.sin(index * TURN) * reach * AREA.ry - lean;
      if (free(x, y, towns) && isDry({ x, y })) spots.push({ x, y });
    }
    if (spots.length >= count) return spots.slice(0, count);
  }
  return [];
}
