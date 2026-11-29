import { STOPS } from '../voyage/ladder';
import { coreCentre, coreRadius, SPARK_COUNT, sparkHomes, sparkRoom } from './empty-sky-layout';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

describe('where the empty sky stands', () => {
  it('puts the core where the whole-universe stop holds the universe', () => {
    expect(coreCentre(PHONE)).toEqual({ x: 195, y: 844 * STOPS.universe.heldAt });
    expect(coreCentre(DESKTOP).x).toBe(720);
  });

  it('draws the core as the prototype does on a phone and holds it between a floor and a ceiling', () => {
    expect(coreRadius(PHONE)).toBe(47);
    expect(coreRadius({ width: 200, height: 300 })).toBe(40);
    expect(coreRadius(DESKTOP)).toBe(60);
  });

  it.each([
    ['a phone', PHONE],
    ['a narrow phone', { width: 360, height: 740 }],
    ['a short phone', { width: 375, height: 667 }],
    ['a desktop', DESKTOP],
  ])(
    'stands three sparks round the core inside the room left by the header, the rail and the words, on %s',
    (_, size) => {
      const homes = sparkHomes(size);
      const room = sparkRoom(size);
      expect(homes).toHaveLength(SPARK_COUNT);
      for (const home of homes) {
        expect(home.x).toBeGreaterThanOrEqual(room.left);
        expect(home.x).toBeLessThanOrEqual(room.right);
        expect(home.y).toBeGreaterThanOrEqual(room.top);
        expect(home.y).toBeLessThanOrEqual(room.bottom);
      }
    },
  );

  it('keeps a spark off the level rail, whose names stand at the right edge from a third of the height on a phone', () => {
    for (const size of [PHONE, { width: 360, height: 740 }, { width: 430, height: 932 }]) {
      const railTop = size.height * 0.33;
      for (const home of sparkHomes(size))
        if (home.y > railTop - 24 && home.y < railTop + 88 + 24)
          expect(home.x + 24).toBeLessThanOrEqual(size.width - 108);
    }
  });

  it('keeps the sparks apart from each other and off the core, so each is a target of its own', () => {
    for (const size of [PHONE, DESKTOP]) {
      const homes = sparkHomes(size);
      const centre = coreCentre(size);
      homes.forEach((home, index) => {
        expect(Math.hypot(home.x - centre.x, home.y - centre.y)).toBeGreaterThan(coreRadius(size) + 36);
        for (const other of homes.slice(index + 1))
          expect(Math.hypot(home.x - other.x, home.y - other.y)).toBeGreaterThan(60);
      });
    }
  });
});
