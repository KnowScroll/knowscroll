import { BUILT } from './built.js';
import type { ThingEntry } from './entry.js';
import { LIVING } from './living.js';
import { OBJECTS } from './objects.js';
import { WORLD } from './world.js';

const catalogue = { ...LIVING, ...BUILT, ...OBJECTS, ...WORLD } as const;

/** The name of a thing in the library. The drawing package must have a drawing for each. */
export type ThingName = keyof typeof catalogue;
/** The states that this thing has, as names, so that a table about states can be checked to be whole. */
export type StateOf<Name extends ThingName> = (typeof catalogue)[Name]['states'][number];
export const THINGS: Readonly<Record<ThingName, ThingEntry>> = catalogue;
export const THING_NAMES = Object.keys(catalogue) as readonly ThingName[];
export const isThingName = (name: string): name is ThingName => Object.hasOwn(catalogue, name);
