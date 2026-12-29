import { BUILT } from './built.js';
import type { ThingEntry } from './entry.js';
import { LIVING } from './living.js';
import { OBJECTS } from './objects.js';
import { WORLD } from './world.js';

export type { Rest, ThingEntry } from './entry.js';
export { PERSON_LOOKS } from './living.js';
export { isOfYear, yearsInWords, yearsOf, type Years } from './years.js';

const catalogue = { ...LIVING, ...BUILT, ...OBJECTS, ...WORLD } as const;

/** The name of a thing in the library. The drawing package must have a drawing for each. */
export type ThingName = keyof typeof catalogue;
export const THINGS: Readonly<Record<ThingName, ThingEntry>> = catalogue;
export const THING_NAMES = Object.keys(catalogue) as readonly ThingName[];
export const isThingName = (name: string): name is ThingName => Object.hasOwn(catalogue, name);
