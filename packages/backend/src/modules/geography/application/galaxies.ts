import type { PersonalScopeTx } from '../../identity/public.js';
import type { Catalogue } from '../domain/catalogue.js';
import { GALAXY_RULE_VERSION, galaxiesToForm } from '../domain/galaxy.js';
import type { GeographyPorts } from './ports.js';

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
