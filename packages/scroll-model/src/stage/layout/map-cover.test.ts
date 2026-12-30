import { describe, expect, it } from 'vitest';
import type { MapPlace, MapStage } from '../language.js';
import { DIRECTIONS } from '../places.js';
import { LAND, MIDDLE_OF_MAP } from './map-camera.js';
import { mapAt, prepareMap } from './map.js';
import { STAGE_WIDTH, THINGS_HEIGHT, wordWidth } from './measure.js';

const mapOf = (places: Readonly<Record<string, MapPlace>>, show = Object.keys(places)): MapStage => ({
  kind: 'map',
  land: 'inland',
  light: 'day',
  places: { ...places },
  beats: [{ p: 'p1', show: [...show] }],
});
const place = (name: string, where: MapPlace['where'], far = false): MapPlace => ({ name, where, as: 'city', far });
/** About how high a city stands above its spot, for a place of the size of the thread. */
const HOUSES = 58;

describe('a map on a cover', () => {
  it('stands under the title whole, wherever its places lie, and as before when the title has gone', () => {
    for (const where of DIRECTIONS)
      for (const far of [false, true]) {
        const map = prepareMap(mapOf({ one: place('Copenhagen', where, far), two: place('York', 'south') }), 'one');
        const cover = mapAt(map, 0, 1);
        const { camera } = cover;
        const across = (x: number): number => MIDDLE_OF_MAP.x + (x - camera.x) * camera.zoom;
        const up = (y: number): number => -(MIDDLE_OF_MAP.y + (y - camera.y) * camera.zoom);
        for (const { y, scale } of cover.places)
          expect(up(y - (HOUSES * scale) / 1.35), where).toBeLessThan(THINGS_HEIGHT);
        for (const { text, x, y, size } of cover.names) {
          const half = (wordWidth(text) * size) / 2;
          expect(across(x - half), where).toBeGreaterThanOrEqual(0);
          expect(across(x + half), where).toBeLessThanOrEqual(STAGE_WIDTH);
          expect(up(y), where).toBeGreaterThanOrEqual(0);
        }
        expect(camera.x - STAGE_WIDTH / 2 / camera.zoom).toBeGreaterThanOrEqual(LAND.left - 0.01);
        expect(camera.x + STAGE_WIDTH / 2 / camera.zoom).toBeLessThanOrEqual(LAND.right + 0.01);
      }
  });
  it('grows from the ground up while the title goes', () => {
    const map = prepareMap(mapOf({ one: place('Oslo', 'north'), two: place('Rome', 'south') }), 'one');
    const [cover, between, first] = [1, 0.5, 0].map((titled) => mapAt(map, 0, titled).camera);
    if (cover === undefined || between === undefined || first === undefined) throw new Error('no camera');
    expect(cover.zoom).toBeLessThan(between.zoom);
    expect(between.zoom).toBeLessThan(first.zoom);
    const groundIn = ({ y, zoom }: typeof first): number => y - MIDDLE_OF_MAP.y / zoom;
    expect(groundIn(cover)).toBeCloseTo(groundIn(first));
    expect(groundIn(between)).toBeCloseTo(groundIn(first));
  });
  it('is as large as ever when it reaches no higher than the things of a scene', () => {
    const map = prepareMap(mapOf({ one: place('Oslo', 'north'), two: place('Rome', 'south') }, ['two']), 'one');
    expect(mapAt(map, 0, 1).camera.zoom).toBeCloseTo(mapAt(map, 0).camera.zoom);
  });
});
