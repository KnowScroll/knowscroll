import type { ThingEntry } from './entry.js';
import { THINGS, type ThingName } from './things.js';
import { isOfYear, yearsOf } from './years.js';

/**
 * Looks that are the same thing in another time: a man of 1776 wears a cocked hat, and a man of today does not. In each list the plainest
 * comes first. What has no counterpart in another century, a knight or a king, is in none of them.
 */
type Kin = readonly (readonly string[])[];
const PEOPLE: Kin = [
  ['man', 'modern-man', 'man-1700s', 'villager', 'robed'],
  ['gentleman', 'modern-man', 'man-1700s', 'villager', 'robed'],
  ['worker', 'modern-man', 'man-1700s', 'villager'],
  ['farmer', 'modern-man', 'villager'],
  ['woman', 'modern-woman', 'woman-1700s', 'villager-woman'],
  ['lady', 'lady-1800s', 'modern-woman', 'woman', 'woman-1700s', 'villager-woman'],
  ['soldier', 'soldier-1800s', 'soldier-1900s', 'modern-soldier', 'soldier-1700s', 'foot-soldier', 'roman'],
  ['officer', 'soldier-1800s', 'soldier-1900s', 'modern-soldier', 'soldier-1700s', 'foot-soldier', 'roman'],
  ['scientist', 'man', 'man-1700s', 'robed'],
];
const CROWDS: Kin = [
  ['people', 'modern-people', 'people-1700s', 'villagers', 'ancient-people'],
  ['workers', 'modern-people', 'people-1700s', 'villagers'],
  ['women', 'modern-people', 'people-1700s', 'villagers'],
  ['gentlemen', 'modern-people', 'people-1700s', 'villagers', 'ancient-people'],
  ['soldiers', 'soldiers-1800s', 'soldiers-1900s', 'soldier-1700s', 'medieval-soldiers', 'ancient-soldiers'],
];
const KIN: Partial<Record<ThingName, Kin>> = {
  person: PEOPLE,
  portrait: PEOPLE,
  crowd: [...CROWDS, ...PEOPLE],
  rider: [['soldier', 'soldier-1800s']],
  boat: [
    ['sail', 'square-sail'],
    ['man-of-war', 'warship'],
  ],
  train: [['steam', 'modern']],
  car: [['old', 'modern']],
  plane: [['old', 'modern']],
  lamp: [['electric', 'oil']],
  telephone: [['old', 'mobile']],
  computer: [['old', 'laptop']],
};

/** The look in which this thing is met in that year: the one that was asked for, or its counterpart of that time when there is one. */
export function lookInYear(name: ThingName, asked: string | undefined, year: number): string | undefined {
  const entry: ThingEntry = THINGS[name];
  const look = asked ?? entry.looks?.[0];
  if (look === undefined || isOfYear(yearsOf(name, look), year)) return asked;
  const own = KIN[name]?.find(([plainest]) => plainest === look) ?? KIN[name]?.find((group) => group.includes(look));
  return own?.find((each) => isOfYear(yearsOf(name, each), year)) ?? asked;
}
