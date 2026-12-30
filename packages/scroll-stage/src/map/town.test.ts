import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { drawPicture } from '../frame/draw-picture.js';
import { CheckingPen, type KnownSprites } from '../test-support/checking-pen.js';

interface Asked {
  readonly land: string;
  readonly where: string;
  readonly as: string;
  readonly far?: boolean;
  /** Another town, that way. */
  readonly town?: string;
}
/** Everything such a map is made of, and what its land looks like. `known` are the drawings that were made before it. */
function drawnOf({ land, where, as, far = false, town }: Asked, known: KnownSprites = new Map()) {
  const staging = Staging.parse({
    language: 'stage-language.v1',
    thread: 'one',
    drawings: [],
    stages: [
      {
        kind: 'map',
        land,
        light: 'day',
        places: {
          one: { name: 'Alexandria', where, as, far },
          ...(town === undefined ? {} : { two: { name: 'Bath', where: town, as: 'town' } }),
        },
        beats: [{ p: 'p1', show: town === undefined ? ['one'] : ['one', 'two'] }],
      },
    ],
  });
  const pen = new CheckingPen(known);
  drawPicture(pen, pictureAt(prepareStaging(staging), 1), { above: 380, titleEnds: 300, time: 0, more: null });
  expect(pen.finish()).toEqual([]);
  const lands = [...known].filter(([key]) => key.startsWith('land '));
  return { marks: pen.marks, land: lands[0], fills: pen.marks.filter((mark) => mark.startsWith('fill ')).length };
}

describe('a port', () => {
  it.each([
    ['at the sea', 'coast-north', 3],
    ['inland', 'inland', 0],
  ] as const)('is drawn with its ships %s', (_, land, ships) => {
    const fillsOf = (as: string): number => drawnOf({ land, where: 'north', as }).fills;
    // A town of the same land has the same houses and no ships. A ship is a hull and a sail.
    expect(fillsOf('port') - fillsOf('town')).toBe(ships * 2);
  });

  it.each(['coast-north', 'coast-east', 'coast-south', 'coast-west'])(
    'has a bay in the land that is drawn, under a key of its own: %s',
    (land) => {
      const [port, town] = ['port', 'town'].map((as) => drawnOf({ land, where: 'middle', as }).land);
      expect(port?.[1]).not.toBe(town?.[1]);
      expect(port?.[0]).not.toBe(town?.[0]);
    },
  );

  it('never gets the coast of the map before it, where the bay was wider', () => {
    // The pen says it when two lands that differ have one name.
    const known: KnownSprites = new Map();
    drawnOf({ land: 'coast-north', where: 'middle', as: 'port' }, known);
    drawnOf({ land: 'coast-north', where: 'middle', as: 'port', town: 'north-east' }, known);
    expect([...known.keys()].filter((key) => key.startsWith('land '))).toHaveLength(2);
  });

  it('stands on its land and on no islet, also when it lies far out', () => {
    const fillsOf = (as: string, far: boolean): number =>
      drawnOf({ land: 'coast-north', where: 'north', as, far }).fills;
    expect(fillsOf('port', true)).toBe(fillsOf('port', false));
    expect(fillsOf('town', true)).toBe(fillsOf('town', false) + 1);
  });
});

/** Half as wide as the ground of an islet is: a closed curve through 22 spots. */
function halfOfIslet(marks: readonly string[]): number {
  const CORNERS = 22;
  const isCurve = (mark: string | undefined): boolean => mark?.startsWith('curve ') === true;
  const start = marks.findIndex((_, index) =>
    Array.from({ length: CORNERS }, (_corner, step) => marks[index + step]).every(isCurve),
  );
  const across = marks.slice(start, start + CORNERS).map((mark) => Number(mark.split(' ').at(-2)));
  return (Math.max(...across) - Math.min(...across)) / 2;
}

describe('an islet', () => {
  it.each([
    ['town', 29],
    ['city', 42],
    ['mills', 40],
  ] as const)('is wider than the %s on it', (as, half) => {
    const THREAD = 1.35;
    expect(halfOfIslet(drawnOf({ land: 'open-sea', where: 'middle', as }).marks)).toBeGreaterThan(half * THREAD);
  });
});
