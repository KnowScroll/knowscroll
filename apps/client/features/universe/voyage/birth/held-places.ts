import { useContext, useSyncExternalStore } from 'react';
import { planetCountOf, type UniverseIndex } from '../../universe-layout';
import { NO_HELD } from './birth-hold';
import { SkyBirthContext } from './sky-birth';

const NOTHING = (): (() => void) => () => undefined;

/**
 * The places the stage holds back for a birth in the sky, which the header must not count yet: none where no story is
 * told in the sky (the switch off, reduced motion, a friend's Universe). The same set until it changes, so a reader
 * draws again only then.
 */
export function useHeldPlaces(): ReadonlySet<string> {
  const skyBirth = useContext(SkyBirthContext);
  const held = () => skyBirth?.getState().held ?? NO_HELD;
  return useSyncExternalStore(skyBirth?.subscribe ?? NOTHING, held, held);
}

/** How many stars the map shows: the held ones are in `index` but are not there yet. */
export function starsShown(index: UniverseIndex, held: ReadonlySet<string>): number {
  if (held.size === 0) return index.systems.length;
  return index.systems.filter((system) => !held.has(system.objectId)).length;
}

/** How many planets the star shows: those held for a birth are not counted until they appear. */
export function planetsShown(index: UniverseIndex, systemId: string, held: ReadonlySet<string>): number {
  const count = planetCountOf(index, systemId);
  if (held.size === 0) return count;
  const heldHere = (index.planets.get(systemId) ?? []).filter((planet) => held.has(planet.objectId)).length;
  return Math.max(0, count - heldHere);
}
