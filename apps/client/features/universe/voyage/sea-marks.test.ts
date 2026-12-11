import { buildGlobe, chartWorld, type GlobeWorld } from '@knowscroll/scene-core';
import { paletteOf, type PlanetPalette } from '../planet/planet-palette';
import { SEA_MARK_COUNT, SEA_MARK_LATITUDE, seaMarkPlaces, seaMarkShape } from './sea-marks';
import {
  BAND_WIDTH,
  createWorldPainter,
  groundPatchOf,
  type WorldTexture,
  type WorldTextureInput,
} from './world-texture';

const SPEC = { seed: '1234567890abcdef1234567890abcdef', type: 'scorched', variant: 0, siteCount: 12 } as const;
const world: GlobeWorld = buildGlobe(SPEC);
const chart = chartWorld(
  world,
  [0, 2, 3, 5, 8].map((site) => ({ objectId: `region-${site}`, site })),
);
const PHONE = { width: 390, height: 844 };

function paintAll(input: WorldTextureInput): WorldTexture {
  const painter = createWorldPainter(input);
  while (!painter.step(Infinity));
  return painter.result();
}

const unmarked = (palette: PlanetPalette): PlanetPalette => ({ ...palette, seaMark: null });

describe('where the sea marks are', () => {
  it('is 46 places, the same every time for one world, within the latitudes the prototype scatters them over', () => {
    const places = seaMarkPlaces(world);
    expect(places).toHaveLength(SEA_MARK_COUNT);
    expect(seaMarkPlaces(world)).toEqual(places);
    for (const place of places) {
      expect(place.turn).toBeGreaterThanOrEqual(0);
      expect(place.turn).toBeLessThan(1);
      expect(Math.abs(place.lat)).toBeLessThanOrEqual(SEA_MARK_LATITUDE);
    }
  });

  it('differs from one world to another', () => {
    const other = buildGlobe({ ...SPEC, seed: 'fedcba0987654321fedcba0987654321' });
    expect(seaMarkPlaces(other)).not.toEqual(seaMarkPlaces(world));
  });
});

describe('what a sea mark looks like', () => {
  it('is none on a gas giant, a filled floe on a frozen world, and a stroked line for waves, lava and craters', () => {
    expect(seaMarkShape('bands', 0)).toBeNull();
    expect(seaMarkShape('floes', 0)?.fill).toBe(true);
    for (const detail of ['waves', 'lava', 'craters'] as const) expect(seaMarkShape(detail, 0)?.fill).toBe(false);
  });

  it('draws craters of radius 5, 7 and 9 in turn, as the prototype does by place', () => {
    const radiusOf = (index: number) => Math.max(...seaMarkShape('craters', index)!.loops[0]!.map(Math.abs));
    expect([0, 1, 2, 3].map(radiusOf)).toEqual([5, 7, 9, 5]);
  });

  it('keeps every mark within 10 points of its centre, as x and y pairs', () => {
    for (const detail of ['waves', 'floes', 'lava', 'craters'] as const)
      for (const loop of seaMarkShape(detail, 2)!.loops) {
        expect(loop.length % 2).toBe(0);
        for (const value of loop) expect(Math.abs(value)).toBeLessThanOrEqual(10);
      }
  });

  it('has an ink on every planet type but a gas giant, with the prototype alpha', () => {
    expect(paletteOf('gas', 0).seaMark).toBeNull();
    expect(paletteOf('scorched', 0).seaMark).toEqual({ colour: '#ff9646', alpha: 0.6 });
    for (const type of ['lush', 'ocean', 'frozen', 'barren'] as const)
      expect(paletteOf(type, 0.3).seaMark).not.toBeNull();
  });
});

describe('painting the sea marks', () => {
  const palette = paletteOf('scorched', 0);

  it('marks the ground patch round a mark, and never changes a pixel of land', () => {
    let marked = 0;
    let landChanged = 0;
    for (const place of seaMarkPlaces(world).slice(0, 3)) {
      const patch = groundPatchOf({ x: place.turn * BAND_WIDTH, lat: place.lat }, PHONE);
      // A quarter of the texels the ground would use: the same window and marks, painted quickly.
      const size = { width: Math.round(patch.width / 4), height: Math.round(patch.height / 4) };
      const input = { world, chart, ...size, patch };
      const withMarks = paintAll({ ...input, palette }).data;
      const without = paintAll({ ...input, palette: unmarked(palette) }).data;
      for (let at = 0; at < without.length; at += 4) {
        const differs =
          withMarks[at] !== without[at] ||
          withMarks[at + 1] !== without[at + 1] ||
          withMarks[at + 2] !== without[at + 2] ||
          withMarks[at + 3] !== without[at + 3];
        if (!differs) continue;
        if (without[at + 3] === 255) landChanged += 1;
        else marked += 1;
      }
    }
    expect(landChanged).toBe(0);
    expect(marked).toBeGreaterThan(0);
  });

  it('leaves the whole-band texture the globe wears from orbit without marks', () => {
    const input = { world, chart, width: 512, height: 256 };
    const same = Buffer.compare(
      paintAll({ ...input, palette }).data,
      paintAll({ ...input, palette: unmarked(palette) }).data,
    );
    expect(same).toBe(0);
  });
});
