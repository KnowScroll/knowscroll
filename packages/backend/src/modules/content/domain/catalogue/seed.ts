import { SYSTEM_CLOSENESS, type SystemCloseness } from '../library/closeness.js';
import type { LibrarySystem } from '../library/plan.js';
import { nodesOfPlan } from './plan-import.js';
import { planRelease, type ReleasePlan } from './release.js';
import { makeSnapshot, type CatalogueSnapshot } from './snapshot.js';
import type { ClosenessRow, JsonHash } from './types.js';

/** The first release: the library plan as it was when the catalogue was code, every topic servable (nothing changes for a reader). */
export function seedRelease(
  systems: readonly LibrarySystem[],
  hash: JsonHash,
): Extract<ReleasePlan, { kind: 'release' }> {
  const plan = planRelease(
    { releaseId: 0, digest: '', nodes: [], revisions: [], closeness: [] },
    nodesOfPlan(systems).map((draft) => ({ kind: 'add', draft })),
    hash,
    { visibleOnAdd: true },
  );
  if (plan.kind !== 'release') throw new Error(`CATALOGUE_SEED_INVALID:${plan.kind}`);
  const closeness = seedCloseness(systems);
  return { ...plan, newCloseness: closeness, rows: { ...plan.rows, closeness } };
}

/**
 * The scores the first release holds: the authored pairs between the systems of the plan it was seeded from. A plan that is not the
 * library's (a test's) simply has fewer pairs; the unit test of the library plan is what insists on every pair.
 */
export function seedCloseness(
  systems: readonly LibrarySystem[],
  authored: readonly SystemCloseness[] = SYSTEM_CLOSENESS,
): readonly ClosenessRow[] {
  const held = new Set(systems.map((system) => system.id));
  return authored
    .filter((pair) => held.has(pair.a) && held.has(pair.b))
    .map((pair) => ({ systemA: pair.a, systemB: pair.b, score: pair.score, introducedIn: 1 }));
}

/**
 * The catalogue the library plan seeds, as a snapshot: for tests and for the plan import, never for a use case, which reads
 * the `Catalogue` port. Its digest is the one stored for the seeded release, which `catalogue-equivalence` checks against a migrated database.
 */
export const seedSnapshot = (systems: readonly LibrarySystem[], hash: JsonHash): CatalogueSnapshot =>
  makeSnapshot(seedRelease(systems, hash).rows, hash);
