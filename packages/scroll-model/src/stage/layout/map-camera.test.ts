import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MapBeat, MapPlace, MapStage } from '../language.js';
import { DIRECTIONS } from '../places.js';
import { mapAt, prepareMap } from './map.js';
import { LAND, MIDDLE_OF_MAP } from './map-camera.js';
import { STAGE_WIDTH, wordWidth } from './measure.js';

const mapOf = (places: Readonly<Record<string, MapPlace>>, beats: readonly MapBeat[]): MapStage => ({
  kind: 'map',
  land: 'open-sea',
  light: 'day',
  places: { ...places },
  beats: [...beats],
});
const PORT: MapPlace = { name: 'Breasclete', where: 'middle', as: 'port' };
const ISLES: MapPlace = { name: 'Flannan Isles', where: 'west', far: true, as: 'lighthouse' };

describe('the camera of a map', () => {
  it('comes near when only two places are to be seen, and shows the land whole for villages', () => {
    const both = ['port', 'isles'];
    const map = prepareMap(
      mapOf({ port: PORT, isles: ISLES }, [
        { p: 'p1', show: both },
        { p: 'p2', show: both, villages: 40 },
      ]),
      'isles',
    );
    const near = mapAt(map, 0);
    expect(near.camera.zoom).toBeGreaterThan(1.3);
    const across = near.places.map((place) => STAGE_WIDTH / 2 + (place.x - near.camera.x) * near.camera.zoom);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(190);
    expect(mapAt(map, 1).camera).toEqual({ ...MIDDLE_OF_MAP, zoom: 1 });
  });

  it('goes further away for ports that lie at both ends of the land', () => {
    const places: Record<string, MapPlace> = {
      one: { name: 'Boston', where: 'east', far: true, as: 'port' },
      two: { name: 'San Francisco', where: 'west', far: true, as: 'town' },
    };
    const land = { ...mapOf(places, [{ p: 'p1', show: ['one', 'two'] }]), land: 'coast-east' as const };
    const { camera, places: laid, names } = mapAt(prepareMap(land, 'one'), 0);
    const across = (x: number): number => STAGE_WIDTH / 2 + (x - camera.x) * camera.zoom;
    const ships = laid.flatMap(({ x, scale, ships: all }) => all.map((ship) => x + ship.x * scale));
    expect(ships).toHaveLength(3);
    expect(across(Math.max(...ships) + 10)).toBeLessThanOrEqual(STAGE_WIDTH);
    for (const { text, x, size } of names) expect(across(x - (wordWidth(text) * size) / 2)).toBeGreaterThanOrEqual(0);
  });

  it.each(['city', 'mills'] as const)('leaves room at the sides for the wide ground of a %s', (as) => {
    // Short names, so that only the blocks can ask for the room.
    const places: Record<string, MapPlace> = {
      one: { name: 'Bor', where: 'west', as },
      two: { name: 'Ur', where: 'east', as },
    };
    const { camera, places: laid } = mapAt(prepareMap(mapOf(places, [{ p: 'p1', show: ['one', 'two'] }]), 'one'), 0);
    const HALF_OF_ISLET = 56;
    for (const { x, scale } of laid)
      for (const aside of [-HALF_OF_ISLET, HALF_OF_ISLET]) {
        const across = STAGE_WIDTH / 2 + (x + aside * scale - camera.x) * camera.zoom;
        expect(across).toBeGreaterThanOrEqual(-4);
        expect(across).toBeLessThanOrEqual(STAGE_WIDTH + 4);
      }
  });

  it('never cuts off a name, and never shows where the land ends', () => {
    const place = fc.record({
      name: fc.constantFrom('Rome', 'Philadelphia', 'Flannan Isles', 'Bor'),
      where: fc.constantFrom(...DIRECTIONS),
      far: fc.boolean(),
      as: fc.constant('town' as const),
    });
    fc.assert(
      fc.property(fc.array(place, { minLength: 1, maxLength: 5 }), fc.boolean(), (all, numbered) => {
        const places = Object.fromEntries(all.map((each, index) => [`place-${String(index)}`, each]));
        const beat = { p: 'p1', show: Object.keys(places), ...(numbered ? { number: '12' } : {}) };
        const { camera, names } = mapAt(prepareMap(mapOf(places, [beat]), 'place-0'), 0);
        for (const name of names) {
          const middle = STAGE_WIDTH / 2 + (name.x - camera.x) * camera.zoom;
          const half = (wordWidth(name.text) * name.size * camera.zoom) / 2;
          expect(middle - half).toBeGreaterThanOrEqual(0);
          expect(middle + half).toBeLessThanOrEqual(STAGE_WIDTH);
          expect(MIDDLE_OF_MAP.y + (name.y - camera.y) * camera.zoom).toBeLessThanOrEqual(2);
        }
        expect(camera.x - STAGE_WIDTH / 2 / camera.zoom).toBeGreaterThanOrEqual(LAND.left - 0.01);
        expect(camera.x + STAGE_WIDTH / 2 / camera.zoom).toBeLessThanOrEqual(LAND.right + 0.01);
        expect(camera.y + 206 / camera.zoom).toBeLessThanOrEqual(LAND.bottom + 0.01);
      }),
      { numRuns: 400 },
    );
  });
});
