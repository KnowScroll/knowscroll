import { describe, expect, it } from 'vitest';
import type { MapPlace, MapStage } from '../language.js';
import { DIRECTIONS, type Direction } from '../places.js';
import { isDry } from './coast.js';
import type { MapFrame } from './frame.js';
import { MIDDLE_OF_MAP } from './map-camera.js';
import { mapAt, prepareMap } from './map.js';
import { STAGE_WIDTH, wordWidth } from './measure.js';

const COASTS = ['coast-north', 'coast-east', 'coast-south', 'coast-west'] as const;
const AWAY = { 'coast-north': 'south', 'coast-east': 'west', 'coast-south': 'north', 'coast-west': 'east' } as const;
const THREADS = ['here', 'there'] as const;

interface Asked {
  readonly land: MapStage['land'];
  readonly here: Direction;
  readonly there: Direction;
  readonly as?: MapPlace['as'];
  readonly other?: MapPlace['as'];
  readonly thread?: string;
  readonly beat?: Partial<MapStage['beats'][number]>;
}
function mapOf({ land, here, there, as = 'port', other = 'town', thread = 'here', beat = {} }: Asked): MapFrame {
  const places: Record<string, MapPlace> = {
    here: { name: 'Alexandria', where: here, as },
    there: { name: 'Syene', where: there, as: other },
  };
  const beats: MapStage['beats'] = [{ p: 'p1', show: ['here', 'there'], ...beat }];
  return mapAt(prepareMap({ kind: 'map', land, light: 'day', places, beats }, thread), 0);
}
const pairs = DIRECTIONS.flatMap((here) =>
  DIRECTIONS.filter((there) => there !== here).map((there) => ({ here, there })),
);
/** Every map with one port and one town on a coast, the port as what the story is about and not. */
const all = COASTS.flatMap((land) => pairs.flatMap((pair) => THREADS.map((thread) => ({ land, ...pair, thread }))));
const placeOf = (map: MapFrame, id: string): MapFrame['places'][number] => {
  const place = map.places.find((each) => each.id === id);
  if (place === undefined) throw new Error(`no ${id}`);
  return place;
};
const shipsOf = ({ x, y, scale, ships }: MapFrame['places'][number]) =>
  ships.map((ship) => ({ x: x + ship.x * scale, y: y + ship.y * scale, scale }));

describe('a port on a coast', () => {
  it('stays where its direction puts it, like any other place', () => {
    for (const asked of all) {
      const spots = (as: MapPlace['as']) => mapOf({ ...asked, as }).places.map(({ x, y }) => [x, y]);
      expect(spots('port')).toEqual(spots('town'));
    }
  });

  it('has its ships in the water, and the houses of every place are dry', () => {
    let ports = 0;
    for (const asked of all) {
      const map = mapOf(asked);
      const ships = shipsOf(placeOf(map, 'here'));
      if (ships.length > 0) ports += 1;
      for (const { x, y, scale } of ships)
        for (const hull of [-7, 0, 7])
          expect(isDry(map.land, { x: x + hull * scale, y }, map.bays), JSON.stringify(asked)).toBe(false);
      if (map.bays.length === 0) continue;
      const { x, y, scale } = placeOf(map, 'here');
      for (const aside of [-20, 0, 20])
        expect(isDry(map.land, { x: x + aside * scale, y }, map.bays), JSON.stringify(asked)).toBe(true);
      const town = placeOf(map, 'there');
      // A bay takes no ground from a town that had some.
      if (isDry(map.land, town, [])) expect(isDry(map.land, town, map.bays), JSON.stringify(asked)).toBe(true);
    }
    // Three of nine directions point away from the sea, and now and then the town lies in the way.
    expect(ports).toBeGreaterThan(all.length / 2);
  });

  it('has no ships on dry ground: far from the sea, and inland', () => {
    for (const land of COASTS)
      expect(placeOf(mapOf({ land, here: AWAY[land], there: 'middle' }), 'here').ships).toEqual([]);
    expect(placeOf(mapOf({ land: 'inland', here: 'north', there: 'south' }), 'here').ships).toEqual([]);
    expect(placeOf(mapOf({ land: 'open-sea', here: 'north', there: 'south' }), 'here').ships).toHaveLength(3);
  });

  it('leaves the other port its ground and its water', () => {
    let both = 0;
    for (const asked of all) {
      const map = mapOf({ ...asked, other: 'port' });
      const [one, two] = [placeOf(map, 'here'), placeOf(map, 'there')];
      if (one.ships.length > 0 && two.ships.length > 0) both += 1;
      for (const { x, y } of [...shipsOf(one), ...shipsOf(two)])
        expect(isDry(map.land, { x, y }, map.bays), JSON.stringify(asked)).toBe(false);
      for (const { x, y } of [one, two])
        if (isDry(map.land, { x, y }, []))
          expect(isDry(map.land, { x, y }, map.bays), JSON.stringify(asked)).toBe(true);
    }
    expect(both).toBeGreaterThan(all.length / 4);
  });

  it('has its water also under a large number, and its ships stand clear of it', () => {
    for (const here of ['north', 'north-west', 'north-east', 'middle'] as const) {
      const map = mapOf({ land: 'coast-north', here, there: 'south', beat: { number: '5,000' } });
      const ships = shipsOf(placeOf(map, 'here'));
      expect(ships).toHaveLength(3);
      const { camera, number } = map;
      for (const { y, scale } of ships)
        expect(MIDDLE_OF_MAP.y + (y - 26 * scale - camera.y) * camera.zoom).toBeGreaterThan(number?.y ?? 0);
    }
  });

  it('shows its ships whole: inside the picture, and none behind a name', () => {
    for (const asked of all) {
      const map = mapOf(asked);
      const { camera } = map;
      const across = (x: number): number => MIDDLE_OF_MAP.x + (x - camera.x) * camera.zoom;
      const down = (y: number): number => MIDDLE_OF_MAP.y + (y - camera.y) * camera.zoom;
      for (const { x, y, scale } of shipsOf(placeOf(map, 'here'))) {
        expect(across(x - 7 * scale), JSON.stringify(asked)).toBeGreaterThanOrEqual(0);
        expect(across(x + 7 * scale), JSON.stringify(asked)).toBeLessThanOrEqual(STAGE_WIDTH);
        expect(down(y + 3 * scale), JSON.stringify(asked)).toBeLessThanOrEqual(0);
        for (const name of map.names) {
          const half = (wordWidth(name.text) * name.size) / 2;
          const isBeside = x + 7 * scale < name.x - half || x - 7 * scale > name.x + half;
          const isOver = y + 1 * scale < name.y - name.size * 0.75 || y - 2 * scale > name.y;
          expect(isBeside || isOver, `${JSON.stringify(asked)} ${name.text}`).toBe(true);
        }
      }
    }
  });
});

describe('villages', () => {
  it('stand on dry land', () => {
    for (const land of COASTS) {
      const map = mapOf({ land, here: 'middle', there: AWAY[land], beat: { villages: 60 } });
      expect(map.villages).toHaveLength(60);
      for (const village of map.villages) expect(isDry(land, village, map.bays)).toBe(true);
    }
  });
});
