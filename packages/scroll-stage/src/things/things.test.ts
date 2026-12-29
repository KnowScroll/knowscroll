import { isThingName, PERSON_LOOKS, THINGS, type ThingEntry, type ThingName } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { DARK_TONES, PALE_TONES } from '../pen/tones.js';
import { CheckingPen, type KnownSprites } from '../test-support/checking-pen.js';
import { THING_ART } from './index.js';
import type { Look } from './look.js';
import { MORE_ART } from './more.js';

const ALL_ART = { ...THING_ART, ...MORE_ART };
const drawn = Object.keys(ALL_ART)
  .filter(isThingName)
  .flatMap((name) => (THINGS[name].looks ?? ['']).map((look) => [name, look] as const));
const TIMES = [0, 0.7, 3.3, 41.9];

/**
 * A crowd of one kind of person is made of a figure that is drawn under `person` in every state already: asked for a hundred of each,
 * it would only be slow.
 */
const countsOf = (name: ThingName, entry: ThingEntry, look: string): readonly number[] =>
  name === 'crowd' && (PERSON_LOOKS as readonly string[]).includes(look) ? [3] : (entry.count ?? [1]);

/** Everything a story can ask of a thing in one look: each state, on the way from one to the next, few and many, near and far. */
function* asked(name: ThingName, look: string): Generator<Look> {
  const entry: ThingEntry = THINGS[name];
  let index = Math.max(0, entry.looks?.indexOf(look) ?? 0);
  for (const [at, state] of entry.states.entries())
    for (const count of countsOf(name, entry, look))
      for (const share of [1, 0.4]) {
        const next = entry.states[at + 1] ?? entry.states[0];
        const travels = entry.travels === true && index % 2 === 1;
        index += 1;
        yield {
          time: TIMES[index % TIMES.length] ?? 0,
          is: (asking) => (asking === state ? share : 0) + (asking === next ? 1 - share : 0),
          look,
          count,
          sign: entry.lettering === undefined ? '' : 'BANK'.slice(0, entry.lettering),
          thread: entry.canBeThread === true && index % 3 === 0,
          moving: travels ? 1 : 0,
          travelled: index * 13.7,
          detail: index % 2 === 0 ? 1 : 2.4,
          tones: index % 5 === 0 ? PALE_TONES : DARK_TONES,
          seed: index * 7,
        };
      }
}

describe('the drawings of things', () => {
  const known: KnownSprites = new Map();

  it.each(drawn)('draws %s %s in every state', (name, look) => {
    for (const asking of asked(name, look)) {
      const pen = new CheckingPen(known);
      ALL_ART[name](pen, asking);
      expect(pen.finish()).toEqual([]);
      expect(pen.marks.length).toBeGreaterThan(0);
    }
  });
});
