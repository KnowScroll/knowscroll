import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { THING_NAMES, THINGS } from '../catalogue/index.js';
import { LANDS, STAGE_LIMITS, Staging, type MapStage, type SceneBeat } from '../language.js';
import { DIRECTIONS, PLACE_NAMES, PLACES, type Direction } from '../places.js';
import { MANCHESTER_STAGING } from '../test-support/manchester.js';
import type { PlacedThing, SceneFrame } from './frame.js';
import { kindOf } from './kind.js';
import { layPlaces } from './map.js';
import { READING_HEIGHT, STAGE_WIDTH, wordWidth } from './measure.js';
import { pictureAt, prepareStaging } from './picture.js';
import { COAST, wander } from './shore.js';

const IDS = ['one', 'two', 'three', 'four', 'five'] as const;
const thing = fc.constantFrom(...THING_NAMES).map((is) => ({ is }));
const beat: fc.Arbitrary<Omit<SceneBeat, 'p'>> = fc.oneof(
  fc.constant({ shot: 'alone', main: 'one' } as const),
  fc.constant({ shot: 'close', main: 'two' } as const),
  fc.constant({ shot: 'meet', left: 'one', right: 'three' } as const),
  fc.constant({ shot: 'approach', main: 'two', from: 'one' } as const),
  fc.constant({ shot: 'beside', main: 'four', small: 'five' } as const),
  fc.integer({ min: 2, max: 5 }).map((count) => ({ shot: 'wide', things: IDS.slice(0, count) }) as const),
  fc.integer({ min: 2, max: 5 }).map((count) => ({ shot: 'line-up', things: IDS.slice(0, count) }) as const),
  fc.integer({ min: 2, max: 60 }).map((count) => ({ shot: 'many', main: 'three', now: { three: count } }) as const),
);
const stagings = fc
  .record({
    place: fc.constantFrom(...PLACE_NAMES),
    things: fc.tuple(thing, thing, thing, thing, thing),
    beats: fc.array(beat, { minLength: 1, maxLength: 4 }),
  })
  .map(({ place, things, beats }) =>
    Staging.parse({
      language: 'stage-language.v1',
      thread: 'one',
      drawings: [],
      stages: [
        {
          kind: 'scene',
          place,
          light: 'day',
          things: Object.fromEntries(IDS.map((id, index) => [id, things[index]])),
          beats: beats.map((each, index) => ({ ...each, p: `p${index + 1}` })),
        },
      ],
    }),
  );

const sceneAt = (staging: Staging, position: number): SceneFrame => {
  const { under } = pictureAt(prepareStaging(staging), position);
  if (under.kind !== 'scene') throw new Error('not a scene');
  return under;
};
const widthOf = (placed: PlacedThing): number =>
  placed.draw.kind === 'library'
    ? kindOf({ is: placed.draw.name, count: Math.max(1, Math.round(placed.count)) }, []).width * placed.scale
    : 0;

describe('where the layout puts things', () => {
  it('gives somebody who lies the room of somebody who lies, whatever the shot', () => {
    const things = { man: { is: 'person', state: 'lying' }, bed: { is: 'bed' }, two: { is: 'person' } };
    const WIDTHS: Readonly<Record<string, number>> = { man: THINGS.person.wideWhen?.lying ?? 0, bed: 140, two: 26 };
    for (const beat of [
      { shot: 'meet', left: 'man', right: 'bed' },
      { shot: 'wide', things: ['man', 'bed', 'two'] },
      { shot: 'line-up', things: ['two', 'man'] },
    ]) {
      const staging = Staging.parse({
        language: 'stage-language.v1',
        thread: 'one',
        drawings: [],
        stages: [{ kind: 'scene', place: 'bedroom', light: 'day', things, beats: [{ p: 'p1', ...beat }] }],
      });
      const sides = sceneAt(staging, 1).things.map(({ key, x, scale }) => {
        const half = ((WIDTHS[key] ?? 0) * scale) / 2;
        return { left: x - half, right: x + half };
      });
      expect(Math.min(...sides.map(({ left }) => left)), beat.shot).toBeGreaterThan(0);
      expect(Math.max(...sides.map(({ right }) => right)), beat.shot).toBeLessThan(STAGE_WIDTH);
      sides.slice(1).forEach(({ left }, index) => expect(left, beat.shot).toBeGreaterThan(sides[index]?.right ?? 0));
    }
    const [standing, lying] = sceneAt(
      Staging.parse({
        language: 'stage-language.v1',
        thread: 'one',
        drawings: [],
        stages: [
          {
            kind: 'scene',
            place: 'bedroom',
            light: 'day',
            things,
            beats: [{ p: 'p1', shot: 'line-up', things: ['two', 'man'] }],
          },
        ],
      }),
      1,
    ).things;
    expect(lying?.scale).toBe(standing?.scale);
  });

  it('leaves the place of the title free on the cover, and brings the number with the first paragraph', () => {
    const staging = Staging.parse({
      language: 'stage-language.v1',
      thread: 'one',
      drawings: [],
      stages: [
        {
          kind: 'scene',
          place: 'study',
          light: 'day',
          things: { one: { is: 'book' } },
          beats: [{ p: 'p1', shot: 'alone', main: 'one', number: '1852' }],
        },
      ],
    });
    expect(sceneAt(staging, 0).number).toBeNull();
    expect(sceneAt(staging, 0.5).number).toBeNull();
    expect(sceneAt(staging, 1).number).toMatchObject({ alpha: 1 });
  });

  const dated = (stage: object) =>
    sceneAt(
      Staging.parse({
        language: 'stage-language.v1',
        thread: 'one',
        drawings: [],
        stages: [
          {
            kind: 'scene',
            place: 'square',
            light: 'day',
            beats: [{ p: 'p1', shot: 'alone', main: 'one' }],
            ...stage,
          },
        ],
      }),
      1,
    );

  it('hands on the year, and without one tells whether something of today stands in the stage', () => {
    const old = { one: { is: 'book' } };
    const today = { one: { is: 'book' }, two: { is: 'car', look: 'modern' } };
    expect(dated({ year: 1882, things: today })).toMatchObject({ year: 1882, ofToday: false });
    expect(dated({ things: old })).toMatchObject({ year: undefined, ofToday: false });
    expect(dated({ things: today })).toMatchObject({ year: undefined, ofToday: true });
  });

  it('takes its year from what stands there when the stage gives none, and the dress of 1880 cannot be true', () => {
    const person = (look: string) => ({ is: 'person', look });
    const yearWith = (things: object) => dated({ things: { one: { is: 'book' }, ...things } }).year;
    expect(yearWith({ two: person('knight') })).toBe(1560);
    expect(yearWith({ two: person('man-1700s'), three: { is: 'crowd' } })).toBe(1780);
    expect(yearWith({ two: person('roman') })).toBe(560);
    expect(yearWith({ two: { is: 'car', look: 'old' } })).toBe(1906);
    // The dress of 1880 will do, or the two never met: nothing is decided.
    expect(yearWith({ two: person('man') })).toBeUndefined();
    expect(yearWith({ two: person('knight'), three: person('man') })).toBeUndefined();
  });

  it('does not come close while a big number stands above', () => {
    const near = (number?: string) =>
      sceneAt(
        Staging.parse({
          language: 'stage-language.v1',
          thread: 'one',
          drawings: [],
          stages: [
            {
              kind: 'scene',
              place: 'study',
              light: 'day',
              things: { one: { is: 'clock' } },
              beats: [{ p: 'p1', shot: 'close', main: 'one', ...(number === undefined ? {} : { number }) }],
            },
          ],
        }),
        1,
      ).camera.zoom;
    expect([near(), near('24 hours')]).toEqual([1.5, 1]);
  });

  it('keeps every thing whole inside the picture, whatever the shot', () => {
    fc.assert(
      fc.property(stagings, (staging) => {
        const beats = staging.stages[0]?.beats.length ?? 0;
        for (let position = 1; position <= beats; position += 1) {
          for (const placed of sceneAt(staging, position).things) {
            const half = widthOf(placed) / 2;
            expect(placed.x - half).toBeGreaterThanOrEqual(-1);
            expect(placed.x + half).toBeLessThanOrEqual(STAGE_WIDTH + 1);
            expect(placed.y).toBeLessThanOrEqual(0.01);
            expect(placed.y).toBeGreaterThan(-READING_HEIGHT);
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  it('never lets two things cover each other in a row', () => {
    fc.assert(
      fc.property(stagings, (staging) => {
        const stage = staging.stages[0];
        if (stage?.kind !== 'scene') return;
        for (const [index, each] of stage.beats.entries()) {
          if (each.shot === 'many') continue;
          const row = [...sceneAt(staging, index + 1).things].sort((a, b) => a.x - b.x);
          for (const [at, placed] of row.entries()) {
            const right = row[at + 1];
            if (right === undefined) continue;
            const room = right.x - placed.x - (widthOf(placed) + widthOf(right)) / 2;
            expect(room).toBeGreaterThanOrEqual(-0.5);
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  it('never stands one of many on the head of another', () => {
    for (let count = 2; count <= 60; count += 1) {
      const scene = {
        kind: 'scene',
        place: 'field',
        light: 'day',
        things: { hands: { is: 'person', look: 'farmer', count } },
        beats: [{ p: 'p1', shot: 'many', main: 'hands' }],
      };
      const staging = { language: 'stage-language.v1', thread: 'hands', drawings: [], stages: [scene] };
      const hands = sceneAt(Staging.parse(staging), 1).things;
      const rows = [...new Set(hands.map(({ y }) => y))].sort((one, other) => other - one);
      const inRow = (y: number | undefined) => hands.filter((each) => each.y === y);
      for (const [index, y] of rows.entries()) {
        const apart = inRow(y).flatMap((one) => inRow(rows[index + 1]).map((other) => Math.abs(one.x - other.x)));
        const [first] = hands;
        if (apart.length > 0 && first !== undefined)
          expect(Math.min(...apart), `${count} of them`).toBeGreaterThan(widthOf(first) * 0.4);
      }
    }
  });

  it('moves with the finger and never jumps', () => {
    fc.assert(
      fc.property(stagings, (staging) => {
        const beats = staging.stages[0]?.beats.length ?? 0;
        for (let position = 1; position < beats; position += 0.05) {
          const before = new Map(sceneAt(staging, position).things.map((placed) => [placed.key, placed]));
          for (const placed of sceneAt(staging, position + 0.005).things) {
            const same = before.get(placed.key);
            if (same === undefined || same.alpha < 0.02) continue;
            expect(Math.abs(placed.x - same.x)).toBeLessThan(16);
            expect(Math.abs(placed.scale / same.scale - 1)).toBeLessThan(0.12);
          }
        }
      }),
      { numRuns: 60 },
    );
  });

  it('draws a board of six larger than a host, and a crowd without a number as a crowd', () => {
    const crowd = (count: number | undefined): PlacedThing | undefined => {
      const scene = {
        kind: 'scene',
        place: 'hall',
        light: 'day',
        things: { board: { is: 'crowd', count }, king: { is: 'person', look: 'king' } },
        beats: [{ p: 'p1', shot: 'meet', left: 'board', right: 'king' }],
      };
      const staging = { language: 'stage-language.v1', thread: 'king', drawings: [], stages: [scene] };
      return sceneAt(Staging.parse(staging), 1).things.find(({ key }) => key === 'board');
    };
    expect(crowd(6)?.scale).toBeGreaterThan((crowd(60)?.scale ?? 0) * 1.2);
    expect(crowd(undefined)?.count).toBe(24);
  });
  it('takes the moon out of the sky when the story has one of its own', () => {
    const night = (things: object) => ({
      language: 'stage-language.v1',
      thread: 'one',
      drawings: [],
      stages: [
        {
          kind: 'scene',
          place: 'sea',
          light: 'night',
          moon: 'full',
          things: { one: { is: 'boat' }, ...things },
          beats: [{ p: 'p1', shot: 'alone', main: 'one' }],
        },
      ],
    });
    expect(sceneAt(Staging.parse(night({})), 1).sky).toEqual({
      sun: true,
      moon: 'full',
      risen: 1,
      world: true,
    });
    expect(sceneAt(Staging.parse(night({})), 0).sky).toMatchObject({ moon: 'full', risen: 0 });
    expect(sceneAt(Staging.parse(night({ other: { is: 'moon' } })), 1).sky).toEqual({
      sun: false,
      moon: 'none',
      risen: 0,
      world: true,
    });
    // The edge of a world under a whole one would be a second world.
    for (const is of ['earth', 'planet'])
      expect(sceneAt(Staging.parse(night({ other: { is } })), 1).sky).toMatchObject({ sun: true, world: false });
  });

  it('puts what cannot float on dry ground', () => {
    const staging = Staging.parse({
      ...MANCHESTER_STAGING,
      stages: [
        {
          kind: 'scene',
          place: 'sea',
          light: 'night',
          things: { money: { is: 'boat' }, keeper: { is: 'person', look: 'keeper' } },
          beats: [{ p: 'p1', shot: 'meet', left: 'keeper', right: 'money' }],
        },
      ],
    });
    const { supports, things } = sceneAt(staging, 1);
    expect(PLACES.sea.setting).toBe('water');
    expect(supports.map((support) => support.kind)).toEqual(['rock']);
    expect(things.find((placed) => placed.key === 'keeper')?.y).toBeLessThan(0);
    expect(things.find((placed) => placed.key === 'money')?.y).toBe(0);
  });
});

describe('the reading position', () => {
  const staging = prepareStaging(Staging.parse(MANCHESTER_STAGING));

  it('shows the first picture on the cover, and its moon when the title has gone', () => {
    const first = pictureAt(staging, 1);
    if (first.under.kind !== 'scene') throw new Error('not a scene');
    const sky = { ...first.under.sky, risen: 0 };
    expect(pictureAt(staging, 0)).toEqual({ ...first, under: { ...first.under, titled: 1, sky } });
    expect(pictureAt(staging, 0.95)).toEqual(first);
  });
  it('tears the paper only between two stages', () => {
    expect(pictureAt(staging, 1.5).over).toBeNull();
    const torn = pictureAt(staging, 2.5).over;
    expect(torn?.torn).toBeGreaterThan(0);
    expect(torn?.torn).toBeLessThan(1);
    expect(pictureAt(staging, 3).over).toBeNull();
  });
  it('gives the reader the slider of a share', () => {
    const at = (slide: number) => {
      const { under } = pictureAt(staging, 20, slide);
      return under.kind === 'scene' ? under.share?.part : null;
    };
    expect(at(0)).toEqual({ from: 17, to: 54, share: 0 });
    expect(at(1)).toEqual({ from: 17, to: 54, share: 1 });
  });
});

describe('a map', () => {
  it('keeps places apart that lie in the same direction', () => {
    const spots = [
      ...layPlaces({
        a: { name: 'A', where: 'north', as: 'town' },
        b: { name: 'B', where: 'north', as: 'town' },
        c: { name: 'C', where: 'middle', as: 'town' },
        d: { name: 'D', where: 'north-east', as: 'town' },
      }).values(),
    ];
    spots.forEach((spot, index) => {
      for (const other of spots.slice(index + 1)) {
        expect(Math.abs(spot.x - other.x) > 80 || Math.abs(spot.y - other.y) > 58).toBe(true);
      }
    });
  });

  it('puts a port at the sea of its land, and other places where they were', () => {
    const at = (land: MapStage['land'], where: Direction, as: 'port' | 'town') =>
      layPlaces(
        { here: { name: 'Alexandria', where, as }, there: { name: 'Syene', where: 'south', as: 'town' } },
        { land },
      );
    const shore = {
      x: expect.any(Number) as number,
      y: COAST.north + 11 + wander(at('coast-north', 'north', 'town').get('here')?.x ?? 0),
    };
    expect(at('coast-north', 'north', 'port').get('here')).toEqual(shore);
    expect(at('coast-north', 'north', 'port').get('there')).toEqual(at('inland', 'north', 'port').get('there'));
    const east = at('coast-east', 'middle', 'port').get('here');
    expect(east?.x).toBeCloseTo(COAST.east + wander(east?.y ?? 0) - 11);
    for (const [land, where, as] of [
      ['inland', 'north', 'port'],
      ['coast-north', 'north', 'town'],
      // A port in the south of a land whose sea lies north is one on a river. The other place is not to end up south of it.
      ['coast-north', 'south-west', 'port'],
      ['coast-south', 'middle', 'port'],
    ] as const)
      expect(at(land, where, as)).toEqual(at('inland', where, as));
  });

  it('keeps the names of its places apart, however long they are', () => {
    const place = fc.record({
      name: fc.constantFrom('Bury', 'Portsmouth', 'Old Faithful', 'Kepler Cascades', 'Manchester', 'Rouen'),
      where: fc.constantFrom(...DIRECTIONS),
      as: fc.constantFrom('town' as const, 'port' as const),
    });
    fc.assert(
      fc.property(
        fc.array(place, { minLength: 2, maxLength: STAGE_LIMITS.mapPlaces }),
        fc.boolean(),
        fc.constantFrom(...LANDS),
        (all, numbered, land) => {
          const places = Object.fromEntries(all.map((each, index) => [`place-${index}`, each]));
          const staging = Staging.parse({
            language: 'stage-language.v1',
            thread: 'place-0',
            drawings: [],
            stages: [
              {
                kind: 'map',
                land,
                light: 'day',
                places,
                beats: [{ p: 'p1', show: Object.keys(places), ...(numbered ? { number: '184' } : {}) }],
              },
            ],
          });
          const { under } = pictureAt(prepareStaging(staging), 1);
          if (under.kind !== 'map') throw new Error('not a map');
          under.names.forEach((name, index) => {
            for (const other of under.names.slice(index + 1)) {
              const halves = (wordWidth(name.text) * name.size + wordWidth(other.text) * other.size) / 2;
              const beside = Math.abs(name.x - other.x) - halves;
              const above = Math.abs(name.y - other.y) - (name.size + other.size) / 2;
              expect(beside > 4 || above > 4).toBe(true);
            }
          });
        },
      ),
      { numRuns: 400 },
    );
  });
});
