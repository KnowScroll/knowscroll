import { canonicalSha256 } from '@knowscroll/scroll-model';
import { seedSnapshot } from '../domain/catalogue/seed.js';
import { labelOfId, makeSnapshot, type CatalogueSnapshot } from '../domain/catalogue/snapshot.js';
import type { NodeRow, RevisionRow } from '../domain/catalogue/types.js';
import type { Catalogue } from '../application/catalogue.js';
import { LIBRARY_SYSTEMS } from '../domain/library/index.js';

/**
 * The topic catalogue (#674, D-419): systems, topics and facets as data in Postgres, released in numbered steps, so a topic is added
 * with no deploy. A use case asks the `Catalogue` port for one snapshot and reads everything of it from there, so a rule that looks
 * twice never sees two releases. A Geography run pins the release it was frozen against and reads that one for ever.
 */
export { CONCEPT_CATALOGUE_VERSION, FORMATION_DEFAULTS } from '../domain/catalogue/types.js';
export type { FormationPolicy } from '../domain/catalogue/types.js';
export type {
  CatalogueConcept,
  CatalogueFacet,
  CatalogueSnapshot,
  FacetMeaning,
} from '../domain/catalogue/snapshot.js';
export { SHORTLIST_TOPICS, shortlistTopics } from '../domain/catalogue/shortlist.js';
export type { Catalogue } from '../application/catalogue.js';
export const CATALOGUE = Symbol('content.catalogue');
/** The catalogue the library plan seeds (release 1): the fixture tests read, and the source `content catalogue sync` imports. Never what a use case reads. */
export function planSnapshot(): CatalogueSnapshot {
  seeded ??= seedSnapshot(LIBRARY_SYSTEMS, canonicalSha256);
  return seeded;
}
let seeded: CatalogueSnapshot | undefined;
/**
 * A catalogue of invented concepts, for tests that need more (or other) topics than the library plan has: each concept is a
 * system (`parent: null`) or a topic under one, with the facet ids it lists, all servable unless `status` says a topic waits for supply
 * (`waiting`) or is retired (`retired`, with its facets). Labelled fixture: never product data.
 */
export function fixtureSnapshot(
  concepts: readonly { readonly id: string; readonly parent: string | null; readonly facets?: readonly string[] }[],
  releaseId = 1,
  status: { readonly waiting?: readonly string[]; readonly retired?: readonly string[] } = {},
  /** The formation thresholds a node sets, by node id (D-419): the others keep the defaults. */
  policies: Readonly<
    Record<
      string,
      {
        readonly systemUnits?: number;
        readonly planetUnits?: number;
        readonly planetFacets?: number;
        /** A system's galaxy override (D-492): 0 is never, 1 to 12 that number; absent leaves it to the rule. */
        readonly galaxyPlanets?: number;
      }
    >
  > = {},
  /** The question of a system or a topic, by node id (#976): a node not named has none. */
  questions: Readonly<Record<string, string>> = {},
): CatalogueSnapshot {
  const nodes: NodeRow[] = [];
  const revisions: RevisionRow[] = [];
  const add = (id: string, kind: NodeRow['kind'], parentId: string | null, visible: boolean, retired = false) => {
    nodes.push({
      nodeId: id,
      kind,
      parentId,
      seq: nodes.length + 1,
      introducedIn: releaseId,
      visibleIn: visible ? releaseId : null,
      retiredIn: retired ? releaseId : null,
      mergedInto: null,
    });
    const meaning = `Fixture meaning of ${id}, invented for a test.`;
    revisions.push({
      nodeId: id,
      revision: 1,
      introducedIn: releaseId,
      label: labelOfId(id),
      meaning,
      meaningSha256: canonicalSha256(meaning),
      question: kind === 'facet' ? null : (questions[id] ?? null),
      compatibleWith: [],
      systemUnits: policies[id]?.systemUnits ?? null,
      planetUnits: policies[id]?.planetUnits ?? null,
      planetFacets: policies[id]?.planetFacets ?? null,
      galaxyPlanets: kind === 'system' ? (policies[id]?.galaxyPlanets ?? null) : null,
      sceneFamily: kind === 'system' ? 'terraced.v1' : null,
      haze: kind === 'system' ? 'teal' : null,
    });
  };
  for (const concept of concepts) {
    const retired = status.retired?.includes(concept.id) ?? false;
    const visible = concept.parent !== null && !(status.waiting?.includes(concept.id) ?? false);
    add(concept.id, concept.parent === null ? 'system' : 'topic', concept.parent, visible, retired);
    for (const facet of concept.facets ?? []) add(facet, 'facet', concept.id, false, retired);
  }
  return makeSnapshot(
    { releaseId, digest: canonicalSha256(concepts), nodes, revisions, closeness: [] },
    canonicalSha256,
  );
}
/** A `Catalogue` that always answers one snapshot: for a test that needs no database. */
export const staticCatalogue = (snapshot: CatalogueSnapshot): Catalogue => ({
  current: () => Promise.resolve(snapshot),
  release: (releaseId) => Promise.resolve(releaseId === snapshot.releaseId ? snapshot : undefined),
});
export type { HazeFamilyName } from '../domain/library/plan.js';
