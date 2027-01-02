import { describe, expect, it } from 'vitest';
import type { MapPlace, MapStage } from '../language.js';
import { DIRECTIONS, type Direction } from '../places.js';
import { isDry, isInWater, SIDE_OF } from './coast.js';
import type { MapFrame, MapSpot } from './frame.js';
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
  readonly thereFar?: boolean;
  readonly beat?: Partial<MapStage['beats'][number]>;
}
function mapOf({
  land,
  here,
  there,
  as = 'port',
  other = 'town',
  thread = 'here',
  thereFar = false,
  beat = {},
}: Asked): MapFrame {
  const places: Record<string, MapPlace> = {
    here: { name: 'Alexandria', where: here, as },
    there: { name: 'Syene', where: there, as: other, far: thereFar },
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
const isInTheSea = ({ land, bays }: MapFrame, spot: MapSpot): boolean => {
  const side = SIDE_OF[land];
  if (side === null) throw new Error('no coast');
  return isInWater(side, spot, bays);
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
          expect(isInTheSea(map, { x: x + hull * scale, y }), JSON.stringify(asked)).toBe(true);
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

  it('has no ships on dry ground: on the far side of its land, and inland', () => {
    const alone = (land: MapStage['land'], where: Direction): MapFrame => {
      const beats: MapStage['beats'] = [{ p: 'p1', show: ['here'] }];
      const places: MapStage['places'] = { here: { name: 'Alexandria', where, as: 'port' } };
      return mapAt(prepareMap({ kind: 'map', land, light: 'day', places, beats }, 'here'), 0);
    };
    for (const land of COASTS) expect(placeOf(alone(land, AWAY[land]), 'here').ships).toEqual([]);
    expect(placeOf(alone('inland', 'north'), 'here').ships).toEqual([]);
  });

  it('has its ships around its own island in the open sea, clear of the ground and of its name', () => {
    for (const thread of THREADS) {
      const map = mapOf({ land: 'open-sea', here: 'north', there: 'south', thread });
      const { y, scale, ships } = placeOf(map, 'here');
      expect(ships).toHaveLength(3);
      const name = map.names.find(({ text }) => text === 'Alexandria');
      for (const ship of ships) {
        // The ground of the island reaches about this far down from the middle of its place.
        expect(ship.y).toBeGreaterThan(18);
        expect(y + ship.y * scale).toBeLessThan((name?.y ?? NaN) - (name?.size ?? NaN) * 0.75);
      }
    }
  });

  it('has both ends of every hull in the water beside any neighbour', () => {
    const kinds = ['port', 'lighthouse', 'city', 'town'] as const;
    for (const land of COASTS)
      for (const pair of pairs)
        for (const other of kinds)
          for (const thread of THREADS) {
            const map = mapOf({ land, ...pair, other, thread, thereFar: true });
            for (const id of THREADS)
              for (const { x, y, scale } of shipsOf(placeOf(map, id)))
                for (const end of [-7, 7])
                  expect(
                    isInTheSea(map, { x: x + end * scale, y }),
                    `${land} ${JSON.stringify(pair)} ${other} ${thread}`,
                  ).toBe(true);
          }
  });

  it('keeps its water when the land comes out to a neighbour that lies far', () => {
    for (const [land, here, there, other] of [
      ['coast-west', 'south-west', 'west', 'lighthouse'],
      ['coast-east', 'north-east', 'east', 'port'],
    ] as const) {
      const map = mapOf({ land, here, there, other, thereFar: true });
      const ships = shipsOf(placeOf(map, 'here'));
      expect(ships).toHaveLength(3);
      for (const ship of ships) expect(isInTheSea(map, ship)).toBe(true);
    }
  });

  it('shares a coast with the port beside it: a bay is narrower where a wide one does not fit', () => {
    const both = pairs.filter(({ here, there }) => {
      const map = mapOf({ land: 'coast-south', here, there, other: 'port' });
      return map.bays.length === 2;
    });
    expect(both).toContainEqual({ here: 'middle', there: 'south-east' });
  });

  it('has its water before another port gets any, when the story is about it', () => {
    for (const asked of all) {
      const alone = asked.thread === 'here' ? mapOf(asked) : mapOf({ ...asked, as: 'town', other: 'port' });
      const both = mapOf({ ...asked, other: 'port' });
      const shipsOfIt = (map: MapFrame) => placeOf(map, asked.thread).ships;
      expect(shipsOfIt(both), JSON.stringify(asked)).toEqual(shipsOfIt(alone));
    }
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
          // Under the picture lies the ground, and a letter reaches a little below its line.
          expect(down(name.y), JSON.stringify(asked)).toBeLessThan(-8);
          const half = (wordWidth(name.text) * name.size) / 2;
          const isBeside = x + 7 * scale < name.x - half || x - 7 * scale > name.x + half;
          const isOver = y + 1 * scale < name.y - name.size * 0.75 || y - 2 * scale > name.y;
          expect(isBeside || isOver, `${JSON.stringify(asked)} ${name.text}`).toBe(true);
        }
      }
    }
  });
});

describe('a lighthouse', () => {
  it('has the sea before it, wherever it stands on its coast', () => {
    const { x, y, scale } = placeOf(
      mapOf({ land: 'coast-east', here: 'middle', there: 'west', as: 'lighthouse' }),
      'here',
    );
    const { bays } = mapOf({ land: 'coast-east', here: 'middle', there: 'west', as: 'lighthouse' });
    expect(isDry('coast-east', { x, y }, bays)).toBe(true);
    expect(isDry('coast-east', { x: x + 40 * scale, y }, bays)).toBe(false);
  });
});

describe('a place that is no port', () => {
  /** Half of its houses, to the side. */
  const HALF = { city: 40, mills: 40, town: 27, lighthouse: 12 } as const;

  it.each(['city', 'mills', 'town', 'lighthouse'] as const)(
    'has all of its houses on dry ground at the sea: a %s',
    (as) => {
      for (const asked of all) {
        const map = mapOf({ ...asked, as });
        const { x, y, scale, ships } = placeOf(map, 'here');
        expect(ships).toEqual([]);
        if (!isDry(map.land, { x, y }, map.bays)) continue;
        for (const aside of [-HALF[as], HALF[as]])
          expect(isInTheSea(map, { x: x + aside * scale, y }), JSON.stringify(asked)).toBe(false);
      }
    },
  );

  it('stays on its land when a number pushes it down', () => {
    for (const here of ['south', 'south-east', 'south-west'] as const)
      expect(
        isDry(
          'coast-south',
          placeOf(mapOf({ land: 'coast-south', here, there: 'middle', as: 'town', beat: { number: '5,000' } }), 'here'),
          [],
        ),
      ).toBe(true);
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
