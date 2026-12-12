import type { Catalogue } from './catalogue.js';

/**
 * A subject becomes a galaxy for one person (#975, D-492). Plain code decides it, once, from the catalogue release a run pinned and
 * the person's own planets: no model is asked, none can propose it, and the answer is the same every time for the same inputs.
 * Pure: no clock, no store, no randomness.
 *
 * The owner's rule (#928): "the N number can be dynamic and minimum of 3 and rest we can have a algo decide", and "yes" to the
 * proposal. N is how many of a subject's planets a person must have formed.
 */

/** The version stored with every galaxy, so a later rule writes a later version and never rewrites an earlier row. */
export const GALAXY_RULE_VERSION = 'galaxy-rule.v1' as const;

export const GALAXY = {
  /** A subject with fewer servable topics than this never becomes a galaxy by the rule, so a person never has to read everything. */
  minimumServableTopics: 4,
  /** N by the rule is the servable topics less one, from this ... */
  fewestPlanets: 3,
  /** ... to this. */
  mostPlanets: 6,
  /** The most a subject's override may name. */
  mostOverride: 12,
} as const;

/** What the rule reads of a subject: its servable topics (never a retired one) and the catalogue's override. */
export interface GalaxyBasis {
  /** The topics the catalogue marks servable (D-419) and has not retired. A topic still waiting for released supply does not count. */
  readonly servableTopics: number;
  /** The subject's override: `null` leaves it to the rule, 0 is never, 1 to 12 is that number. */
  readonly galaxyPlanets: number | null;
}

/**
 * How many planets a person must have formed under a subject for it to become their galaxy, or `null` when it never does.
 *
 * - An override of 0 is never. An override of 1 to 12 is that number, whatever the servable topics: it skips the four-topic minimum.
 * - Without one, a subject with fewer than 4 servable topics never becomes a galaxy; otherwise N is the servable topics less one,
 *   no fewer than 3 and no more than 6.
 * - An override outside 0 to 12 or not a whole number cannot be stored; it is read as never rather than guessed at.
 */
export function planetsRequired(basis: GalaxyBasis): number | null {
  const { servableTopics, galaxyPlanets } = basis;
  if (galaxyPlanets !== null) {
    if (!Number.isInteger(galaxyPlanets) || galaxyPlanets < 0 || galaxyPlanets > GALAXY.mostOverride) return null;
    return galaxyPlanets === 0 ? null : galaxyPlanets;
  }
  if (servableTopics < GALAXY.minimumServableTopics) return null;
  return Math.min(GALAXY.mostPlanets, Math.max(GALAXY.fewestPlanets, servableTopics - 1));
}

/** One of the person's systems and how many planets they hold under it, whatever the planets' topics became in the catalogue. */
export interface SystemPlanets {
  /** The system's id on the map. */
  readonly objectId: string;
  /** The system's catalogue id. */
  readonly systemId: string;
  readonly planets: number;
}

/** A galaxy to write: the number in force and the planets the person held when it was written. */
export interface GalaxyFormation {
  readonly systemObjectId: string;
  readonly planetsRequired: number;
  readonly planetsAtFormation: number;
}

/**
 * The galaxies a person's planets now call for, in the order the systems are given: each system that holds at least N planets and
 * has no galaxy yet. It never names a system that already has one, so a galaxy is written once, and it never reads a count down:
 * a lowered N promotes at the next call, a raised N promotes no one new and takes no one's galaxy away. A system the catalogue
 * does not hold, or one whose N is "never", is left alone.
 */
export function galaxiesToForm(
  systems: readonly SystemPlanets[],
  existing: ReadonlySet<string>,
  catalogue: Pick<Catalogue, 'galaxyBasis'>,
): readonly GalaxyFormation[] {
  const formed: GalaxyFormation[] = [];
  for (const system of systems) {
    if (existing.has(system.objectId)) continue;
    const required = planetsRequired(catalogue.galaxyBasis(system.systemId));
    if (required === null || system.planets < required) continue;
    formed.push({ systemObjectId: system.objectId, planetsRequired: required, planetsAtFormation: system.planets });
  }
  return formed;
}
