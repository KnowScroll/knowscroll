import { FACET_SCROLLS_LIMIT, FacetScrollsSchema, ReadFacetScrollsSchema } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import { boundedFacetScrolls, provedReadUnits } from '../domain/facet-scrolls.js';
import type { FacetScrollsPorts, ReadOwnFacetScrolls } from './ports.js';

/** Units one read takes from the index: the width of one trusted read. */
const UNITS_READ = 100;
const TITLE_LENGTH = 240;

/**
 * Own facet Scrolls (#977, D-491): the Scrolls the person read under one of their regions' facet, for the galaxy view where a facet
 * is a planet and a Scroll read under it is a region, plus whether the library has a released Scroll of that facet they have not read.
 *
 * Authority: the caller's current personal scope and an active owner, own Universe only. The region is found by id among this
 * person's own places, so another person's id, a place of another kind, a hypothetical region and an unknown id all answer
 * `region_not_found`. A friend's visit never reaches this read (`sharing.ts` carries none).
 *
 * What it reads, in one personal transaction: the region and its planet (the topic) from Geography; the units the person read under
 * the facet, in the order first read, from Personal Context; what that reading proved, from the same trusted read formation uses
 * (Evidence and Content checked under the root); and the library's released Scrolls of the facet, from Content, which is given the
 * proved units and so can name only those. Unread land is never named or counted (D-078, D-491): `more` is the only trace.
 *
 * Side effects: none. It wakes no run, records no exposure and calls no model. Failure: a read whose proof could not be made
 * (content or evidence moved while it was read, or the proof is too wide) answers `unavailable`, never an empty facet. Retry: safe;
 * the read is simply made again.
 */
export function makeReadOwnFacetScrolls(p: FacetScrollsPorts): ReadOwnFacetScrolls {
  return async (authority, input) => {
    const query = ReadFacetScrollsSchema.parse(input);
    const result = await p.withScope(authority, async (scope) => {
      if (!(await p.ownerActive(scope))) return 'scope_refused' as const;
      const facet = await ownFacetOf(p, scope, query.regionId);
      if (!facet) return 'region_not_found' as const;
      const state = await p.store.state(scope);
      const common = {
        version: 'universe-facet-scrolls.v1' as const,
        universeId: scope.authority.universeId,
        privacyEpoch: scope.authority.privacyEpoch,
        personalWatermark: scope.revisionAtEntry,
        geography: {
          revision: state.revision,
          structureRevision: state.structureRevision,
          activityRevision: state.activityRevision,
        },
        regionId: query.regionId,
      };
      const units = await readUnitsOf(p, scope, facet);
      if (units === undefined)
        return FacetScrollsSchema.parse({ ...common, status: 'unavailable', reason: 'temporarily_unavailable' });
      const library = await p.readFacetScrolls(scope, { ...facet, readUnits: units });
      return FacetScrollsSchema.parse({
        ...common,
        status: 'ready',
        scrolls: boundedFacetScrolls(library.read, FACET_SCROLLS_LIMIT, TITLE_LENGTH),
        more: library.hasUnread,
      });
    });
    if (result.kind !== 'entered' || result.value === 'scope_refused')
      return { kind: 'refused', reason: 'scope_refused' } as const;
    if (result.value === 'region_not_found') return { kind: 'refused', reason: 'region_not_found' } as const;
    return { kind: 'read', facetScrolls: result.value } as const;
  };
}

type OwnFacet = {
  readonly catalogue: Awaited<ReturnType<FacetScrollsPorts['catalogue']['current']>>;
  readonly topicId: string;
  readonly facetId: string;
};

/**
 * The topic and facet of one of the caller's own established factual regions, or undefined. The region is read by id under the
 * caller's universe and epoch, its planet by the key the region names, and both must still stand in the current catalogue.
 */
async function ownFacetOf(
  p: FacetScrollsPorts,
  scope: PersonalScopeTx,
  regionId: string,
): Promise<OwnFacet | undefined> {
  const [region] = await p.store.placesById(scope, [regionId]);
  if (!region || region.kind !== 'region' || region.truthStatus !== 'factual') return undefined;
  const planet = (await p.store.places(scope, [region.parentKey]))[0]?.place;
  if (!planet || planet.kind !== 'planet' || planet.truthStatus !== 'factual') return undefined;
  const catalogue = await p.catalogue.current();
  const topic = catalogue.concept(planet.conceptId);
  if (!topic?.parent || !topic.facets.some((facet) => facet.id === region.conceptId)) return undefined;
  return { catalogue, topicId: planet.conceptId, facetId: region.conceptId };
}

/**
 * The units the person's reading proved under the facet, in the order they first read them; undefined when the proof could not be
 * made. Nothing read is an empty list. The index names candidates and the trusted read decides which of them stand.
 */
async function readUnitsOf(
  p: FacetScrollsPorts,
  scope: PersonalScopeTx,
  facet: OwnFacet,
): Promise<readonly string[] | undefined> {
  const candidates = await p.readFirstReads(scope, {
    topicId: facet.topicId,
    facetId: facet.facetId,
    limit: UNITS_READ,
  });
  if (candidates.length === 0) return [];
  const trusted = await p.readTrusted(scope, {
    probes: candidates.map((candidate) => ({
      topicId: facet.topicId,
      facetId: facet.facetId,
      explanationUnitId: candidate.explanationUnitId,
    })),
  });
  if (trusted.availability === 'unavailable') return trusted.reason === 'not_observed' ? [] : undefined;
  return provedReadUnits(
    candidates.map((candidate) => candidate.explanationUnitId),
    trusted.supports,
    facet,
    (meaning) => facet.catalogue.acceptsMeaning(facet.topicId, facet.facetId, meaning),
  );
}
