import type { MapBeat } from '../language.js';
import type { MapSpot, MapWay } from './frame.js';

type Traveller = NonNullable<MapBeat['travel']>['by'];

/** The spot that lies this share of the way along it. */
export function spotAlong({ from, bend, to }: MapWay, share: number): MapSpot {
  const rest = 1 - share;
  return {
    x: rest * rest * from.x + 2 * rest * share * bend.x + share * share * to.x,
    y: rest * rest * from.y + 2 * rest * share * bend.y + share * share * to.y,
  };
}

const RISE = { journey: 34, join: 16 };
/** A way rises a little, away from the names under the places. Where that leads over water it goes round: below, higher up, or past a side. */
const BENDS = [
  [0, -1],
  [0, 1],
  [0, -2],
  [0, 2],
  [1.5, 0],
  [-1.5, 0],
  [0, -4],
  [0, 4],
  [4, 0],
  [-4, 0],
  [0, 7],
  [0, -7],
] as const;
const SPOTS = Array.from({ length: 41 }, (_, index) => index / 40);

/** The first bend that stays on dry land, or the one that leaves it for the least of its length. */
function wayBetween(from: MapSpot, to: MapSpot, rise: number, isDry: (spot: MapSpot) => boolean): MapWay {
  const bent = ([aside, down]: readonly [number, number]): MapWay => ({
    from,
    bend: { x: (from.x + to.x) / 2 + aside * rise, y: (from.y + to.y) / 2 + down * rise },
    to,
  });
  const straight = bent(BENDS[0]);
  // Water lies all around an islet: going round it would only be longer.
  if (!isDry(from) || !isDry(to)) return straight;
  let best = { way: straight, wet: Infinity };
  for (const bend of BENDS) {
    const way = bent(bend);
    const wet = SPOTS.filter((share) => !isDry(spotAlong(way, share))).length;
    if (wet === 0) return way;
    if (wet < best.wet) best = { way, wet };
  }
  return best.way;
}

const GOES_ON_LAND: Readonly<Record<Traveller, boolean>> = {
  coach: true,
  train: true,
  walkers: true,
  riders: true,
  ship: false,
  plane: false,
  signal: false,
};

export const wayOfJourney = (by: Traveller, from: MapSpot, to: MapSpot, isDry: (spot: MapSpot) => boolean): MapWay =>
  wayBetween(from, to, RISE.journey, GOES_ON_LAND[by] ? isDry : () => true);

/** What joins two places may be a road, and a wire does not mind. */
export const wayOfJoin = (from: MapSpot, to: MapSpot, isDry: (spot: MapSpot) => boolean): MapWay =>
  wayBetween(from, to, RISE.join, isDry);
