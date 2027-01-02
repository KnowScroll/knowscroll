import { describe, expect, it } from 'vitest';
import { THINGS, type ThingName } from './index.js';
import { isOfYear, yearsOf } from './years.js';

/** From Rome's republic to today and a little past it: a story may play in any of these years. */
const YEARS = Array.from({ length: 2030 + 500 + 1 }, (_, index) => index - 500);

/** What no story can do without, and the looks that serve for it. */
const NEEDED: readonly (readonly [wanted: string, name: ThingName, looks: readonly string[]])[] = [
  ['a plain man', 'person', ['roman-citizen', 'villager', 'man-1700s', 'man', 'modern-man']],
  ['a plain woman', 'person', ['villager-woman', 'woman-1700s', 'woman', 'modern-woman']],
  ['a crowd', 'crowd', ['ancient-people', 'villagers', 'people-1700s', 'people', 'modern-people']],
  [
    'a soldier',
    'person',
    ['roman', 'foot-soldier', 'soldier-1700s', 'soldier', 'soldier-1800s', 'soldier-1900s', 'modern-soldier'],
  ],
  ['a ship', 'boat', ['square-sail', 'man-of-war', 'steamer', 'warship', 'container-ship']],
];

describe('the years of things', () => {
  it.each(NEEDED)('has %s for every year', (_wanted, name, looks) => {
    const known: readonly string[] = THINGS[name].looks ?? [];
    expect(looks.filter((look) => !known.includes(look))).toEqual([]);
    const without = YEARS.filter((year) => !looks.some((look) => isOfYear(yearsOf(name, look), year)));
    expect(without).toEqual([]);
  });

  it.each([
    ['a soldier on a horse', 'rider', ['soldier', 'soldier-1800s']],
    ['soldiers in ranks', 'crowd', ['soldiers', 'soldiers-1800s']],
  ] as const)('has %s from the shako to the steel helmet', (_wanted, name, looks) => {
    const without = YEARS.filter((year) => year >= 1800 && year <= 1914).filter(
      (year) => !looks.some((look) => isOfYear(yearsOf(name, look), year)),
    );
    expect(without).toEqual([]);
  });
});
