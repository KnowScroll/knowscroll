import type { PersonalScopeTx } from '../../identity/public.js';
import type { Catalogue } from '../domain/catalogue.js';
import { GALAXY_RULE_VERSION, galaxiesToForm } from '../domain/galaxy.js';
import type { GeographyPorts, ReadOwnGalaxies } from './ports.js';

/**
 * Turns subjects into galaxies for one person (#975, D-492): each system whose stored planets have reached the number the pinned
 * catalogue release asks of it gets one galaxy row, once.
 *
 * Authority: the caller's recording scope, inside the apply transaction, after the delta's places are written. Effects: inserts
 * galaxy rows and nothing else. It never touches a place, a place id, a group or a payload, and never deletes or updates a galaxy.
 * Reads: two queries, the person's systems with their planet counts over the whole universe (not the subset an evaluation read, which
 * can be partial) and the galaxies they already hold. Failures: none of its own; a conflict on a galaxy row would be a defect and
 * aborts the apply with the rest.
 *
 * It runs at every applied delta that changes structure (`structureRevision` moves), not only one that forms a planet, so a lowered
 * number takes effect at the person's next structural delta. A delta that only sets activity never calls it. A raised number promotes no one new and takes no one's galaxy away: a galaxy is never read back against the count.
 */
export async function promoteSubjects(
  p: Pick<GeographyPorts, 'store'>,
  scope: PersonalScopeTx,
  catalogue: Pick<Catalogue, 'galaxyBasis'>,
  written: { readonly revision: number; readonly recordedAt: string },
): Promise<number> {
  const systems = await p.store.systemPlanets(scope);
  const existing = await p.store.galaxies(scope);
  const formed = galaxiesToForm(systems, new Set(existing.map((galaxy) => galaxy.systemObjectId)), catalogue);
  if (formed.length === 0) return 0;
  await p.store.saveGalaxies(
    scope,
    formed.map((galaxy) => ({
      systemObjectId: galaxy.systemObjectId,
      formedAt: written.recordedAt,
      revision: written.revision,
      ruleVersion: GALAXY_RULE_VERSION,
      planetsRequired: galaxy.planetsRequired,
      planetsAtFormation: galaxy.planetsAtFormation,
    })),
  );
  return formed.length;
}

/**
 * The person's own galaxies for a caller that already holds the personal scope (#982, D-493: Scenes asks it before it marks a
 * galaxy's moment). `systemId` is the subject's system on the map, the id the place groups read carries too.
 *
 * Authority: the caller's locked personal scope with an active owner; an inactive owner is `refused`. Effects: none, it writes
 * nothing. Reads: one query. Failures: none of its own. A galaxy is never deleted but by erasure, so a galaxy listed once stays
 * listed until the universe is cleared.
 */
export function makeReadOwnGalaxies(p: Pick<GeographyPorts, 'store' | 'ownerActive'>): ReadOwnGalaxies {
  return async (scope) => {
    if (!(await p.ownerActive(scope))) return { kind: 'refused' };
    const galaxies = await p.store.galaxies(scope);
    return {
      kind: 'read',
      galaxies: galaxies.map((galaxy) => ({ systemId: galaxy.systemObjectId, formedAt: galaxy.formedAt })),
    };
  };
}
