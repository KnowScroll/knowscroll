import { describe, expect, it } from 'vitest';
import type { MapBeat, MapPlace, MapStage } from '../language.js';
import { DIRECTIONS } from '../places.js';
import { isDry } from './coast.js';
import type { MapFrame } from './frame.js';
import { mapAt, prepareMap } from './map.js';
import { spotAlong } from './way.js';

const LANDS = ['coast-north', 'coast-east', 'coast-south', 'coast-west', 'island'] as const;
const pairs = DIRECTIONS.flatMap((from) => DIRECTIONS.filter((to) => to !== from).map((to) => ({ from, to })));

function mapOf(
  land: MapStage['land'],
  pair: (typeof pairs)[number],
  as: MapPlace['as'],
  beat: Partial<MapBeat>,
  far = false,
) {
  const places: Record<string, MapPlace> = {
    from: { name: 'Tangier', where: pair.from, as, far },
    to: { name: 'Tunis', where: pair.to, as, far },
  };
  const beats: MapStage['beats'] = [{ p: 'p1', show: ['from', 'to'], ...beat }];
  return mapAt(prepareMap({ kind: 'map', land, light: 'day', places, beats }, 'from'), 0);
}
type Way = MapFrame['joins'][number]['way'];
const isAllDry = ({ land, bays }: MapFrame, way: Way): boolean =>
  Array.from({ length: 41 }, (_, index) => spotAlong(way, index / 40)).every((spot) => isDry(land, spot, bays));
/** An islet has water all around it, so no way to it is dry. */
const hasLand = ({ land, bays, places }: MapFrame): boolean => places.every((place) => isDry(land, place, bays));

describe('a way over the land', () => {
  it.each(['port', 'town'] as const)('leads around the water from every %s to every other', (as) => {
    let asked = 0;
    for (const land of LANDS)
      for (const pair of pairs) {
        const map = mapOf(land, pair, as, { joins: [['from', 'to']], travel: { by: 'coach', from: 'from', to: 'to' } });
        if (!hasLand(map)) continue;
        asked += 1;
        for (const way of [map.travel?.way, map.joins[0]?.way]) {
          if (way === undefined) throw new Error('no way');
          expect(isAllDry(map, way), `${land} ${pair.from} ${pair.to}`).toBe(true);
        }
      }
    expect(asked).toBeGreaterThan((LANDS.length * pairs.length) / 2);
  });

  it('takes the short way to a place that lies in the sea', () => {
    for (const land of LANDS)
      for (const pair of pairs) {
        const beat = { joins: [['from', 'to']], travel: { by: 'train', from: 'from', to: 'to' }, number: '5,000' };
        const map = mapOf(land, pair, 'village', beat as Partial<MapBeat>, true);
        if (hasLand(map)) continue;
        for (const { from, bend, to } of [map.travel?.way, map.joins[0]?.way].flatMap((way) => way ?? []))
          expect(Math.abs(bend.y - (from.y + to.y) / 2), `${land} ${pair.from} ${pair.to}`).toBeLessThan(35);
      }
  });

  it('rises a little where nothing is in its way, and goes straight over the sea by plane', () => {
    const over = { from: 'west', to: 'east' } as const;
    const riseOf = (map: MapFrame): number => {
      const way = map.travel?.way;
      return way === undefined ? NaN : (way.from.y + way.to.y) / 2 - way.bend.y;
    };
    const by = (traveller: 'coach' | 'plane' | 'ship') => ({
      travel: { by: traveller, from: 'from', to: 'to' },
    });
    expect(riseOf(mapOf('inland', over, 'town', by('coach')))).toBe(34);
    expect(riseOf(mapOf('open-sea', over, 'port', by('ship')))).toBe(34);
    expect(riseOf(mapOf('coast-north', { from: 'north-west', to: 'north-east' }, 'port', by('plane')))).toBe(34);
  });
});
