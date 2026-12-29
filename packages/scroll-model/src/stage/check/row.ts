import { THINGS, type ThingEntry, type ThingName } from '../catalogue/index.js';

/** From half as high again as a grown-up, what stands outside is a building, a ship, a tree: nobody has it at their side in one size. */
const ABOVE_A_PERSON = 1.5;
/** Indoors a door or a robot may stand in a row with people. An engine or a loom may not. */
const ABOVE_A_ROOM = 3;

/** In a crowd they are drawn small, so it is a misfit itself. */
const PEOPLE: readonly ThingName[] = ['person', 'board', 'rider'];

function dwarfsPeople(name: ThingName): boolean {
  const { size, outside }: ThingEntry = THINGS[name];
  const height = size[1] / THINGS.person.size[1];
  return height > (outside === true ? ABOVE_A_PERSON : ABOVE_A_ROOM);
}

/**
 * In a line-up everything is drawn equally large. That is right for a row of things that were given for each other, and wrong for three
 * keepers beside a lighthouse of their own height, or for a crowd, which would be a heap of dwarfs.
 */
export function misfitsInRow(names: readonly ThingName[]): ReadonlySet<ThingName> {
  const withPeople = names.some((name) => PEOPLE.includes(name));
  return new Set(
    names.filter((name) => name === 'crowd' || (withPeople && !PEOPLE.includes(name) && dwarfsPeople(name))),
  );
}
