import type { OfferCover } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { PlayLevel } from '../domain/traits.js';
import type {
  EncounterRef,
  EncounterSnapshot,
  EncounterQuery,
  TopicAttribution,
  ContinuityLink,
  ContinuityAdmission,
} from '../domain/discovery.js';
import type { UnseenFirst } from '../domain/unseen-first.js';
import type { DiscoveryLanes } from '../domain/discovery-lanes.js';
import type { AdmissionTx } from '../application/ports.js';

export { UNSEEN_FIRST_MAX_UNITS, validateUnseenFirst, type UnseenFirst } from '../domain/unseen-first.js';
export {
  DISCOVERY_LANE_LIMITS,
  DISCOVERY_LANES,
  validateDiscoveryLanes,
  type DiscoveryLane,
  type DiscoveryLanes,
} from '../domain/discovery-lanes.js';
export {
  validateTopics,
  primaryTopicOf,
  type EncounterRef,
  type EncounterSnapshot,
  type EncounterQuery,
  type TopicAttribution,
  type ContinuityLink,
  type ContinuityAdmission,
} from '../domain/discovery.js';
/**
 * The most topics one discovery read may filter by. A read with more is refused
 * (`DISCOVERY_QUERY_INVALID`), so a caller that gathers topics from open-ended history must keep
 * its most important topics first and slice to this bound.
 */
export const DISCOVERY_MAX_TOPICS = 16;
/** What a read can ask beyond the encounter query: the person's unseen explanations first (policy v2, D-408). */
export interface DiscoveryOptions {
  /**
   * The explanation units the person has met (bounded, see `UNSEEN_FIRST_MAX_UNITS`). Retrieval then orders every lane with
   * the explanations not in the list first and fills what is left with the rest, so a person near the end of the library is
   * not shown a slice that holds only what they have met while unseen explanations exist outside it. Nothing is left out:
   * the rest is the last resort's material.
   */
  readonly unseenFirst?: UnseenFirst;
  /** Explanation units always read first, whatever the condition says: the source's own, so its format twin is found. */
  readonly alwaysUnits?: readonly string[];
  /**
   * Policy v3 (D-420): read named lanes (source, planned, continue, adjacent, explore) with their own quotas instead of the
   * topic, text and general lanes, and label every candidate with the lane that read it. The unseen-first bands and the
   * rotation cursor apply to every lane.
   */
  readonly lanes?: DiscoveryLanes;
}
export type ReadDiscoveryCandidates = (
  scope: PersonalScopeTx,
  query: EncounterQuery & DiscoveryOptions,
) => Promise<readonly EncounterSnapshot[]>;
export type ReadExactEncounter = (
  scope: PersonalScopeTx,
  request: EncounterRef & { readonly capabilities: unknown },
) => Promise<EncounterSnapshot | undefined>;
/**
 * The exact read of an offer about to be made: the same single row as {@link ReadExactEncounter}, with the
 * cover a client draws before it opens a Scroll (`offer-cover.v3`). The cover is returned beside the snapshot
 * and never inside it, because snapshots are frozen into Composer decisions under a strict schema. A Reel, or
 * a Scroll whose stored document gives no valid cover, comes back with none.
 */
export type ReadOfferEncounter = (
  scope: PersonalScopeTx,
  request: EncounterRef & { readonly capabilities: unknown },
) => Promise<{ readonly encounter: EncounterSnapshot; readonly cover?: OfferCover } | undefined>;
/**
 * The covers of offers that were made before, for an answer that is given again: read from the exact revisions, which never change, and
 * without asking whether they may still be offered. It gives no access to a Scroll beyond the cover that its reader has had.
 */
export type ReadOfferCovers = (
  scope: PersonalScopeTx,
  refs: readonly EncounterRef[],
) => Promise<(ref: EncounterRef) => OfferCover | undefined>;
export type ReadContinuations = (scope: PersonalScopeTx, source: EncounterRef) => Promise<readonly ContinuityLink[]>;
/**
 * The `next` link of each of these exact revisions that {@link ReadContinuations} would give, all of them in one read and in no order;
 * a revision without one is left out.
 */
export type ReadNextLinks = (
  scope: PersonalScopeTx,
  sources: readonly EncounterRef[],
) => Promise<readonly Pick<ContinuityLink, 'source' | 'target'>[]>;
export const READ_NEXT_LINKS = Symbol('content.readNextLinks');
export type ResolveContinuityLink = (
  scope: PersonalScopeTx,
  expected: {
    readonly linkId: string;
    readonly source: EncounterRef;
    readonly target: EncounterRef;
    readonly revision?: number;
  },
) => Promise<ContinuityLink | undefined>;
export type ReadEncounterTopics = (scope: PersonalScopeTx, ref: EncounterRef) => Promise<readonly TopicAttribution[]>;
export type ReadSavedMetadata = (
  scope: PersonalScopeTx,
  refs: readonly EncounterRef[],
) => Promise<
  readonly {
    readonly ref: EncounterRef;
    readonly metadata?: EncounterSnapshot['metadata'];
    readonly availability: 'available' | 'corrected' | 'withdrawn';
    readonly currentAssetRevision?: number;
  }[]
>;
/** Saved membership owner supplies at most100 exact refs. Actual kind survives withdrawal;
 * this read conveys no content access, position or encounter authority. */
export type ReadSavedPageMetadata = (
  scope: PersonalScopeTx,
  refs: readonly EncounterRef[],
) => Promise<readonly (Awaited<ReturnType<ReadSavedMetadata>>[number] & { readonly kind: 'reel' | 'scroll' })[]>;
export const READ_SAVED_PAGE_METADATA = Symbol('content.readSavedPageMetadata');
/** Admission composition only. Caller supplies real authorized facts; no title inference. */
export type AdmitContinuity = (tx: AdmissionTx, admission: ContinuityAdmission) => Promise<void>;
export const READ_DISCOVERY_CANDIDATES = Symbol('content.readDiscoveryCandidates');
export const READ_EXACT_ENCOUNTER = Symbol('content.readExactEncounter');
export const READ_OFFER_ENCOUNTER = Symbol('content.readOfferEncounter');
export const READ_OFFER_COVERS = Symbol('content.readOfferCovers');
export const READ_CONTINUATIONS = Symbol('content.readContinuations');
/**
 * How many units the admitted series revision holds (`content.series_units`), or `undefined` when it
 * holds none. The only source of a series total: it is counted, never declared or invented (D-059).
 */
export type ReadSeriesTotal = (
  scope: PersonalScopeTx,
  series: { readonly seriesId: string; readonly seriesRevision: number },
) => Promise<number | undefined>;
export const READ_SERIES_TOTAL = Symbol('content.readSeriesTotal');
export const RESOLVE_CONTINUITY_LINK = Symbol('content.resolveContinuityLink');
export const READ_ENCOUNTER_TOPICS = Symbol('content.readEncounterTopics');
export const READ_SAVED_METADATA = Symbol('content.readSavedMetadata');
/** Historical attribution only: no document/provenance or permission to open withdrawn content. */
export type EncounterAttribution = Pick<
  EncounterSnapshot,
  'explanationUnitId' | 'topics' | 'facets' | 'catalogWatermark' | 'attributionVersion'
>;
export type ReadEncounterAttribution = (
  scope: PersonalScopeTx,
  ref: EncounterRef,
) => Promise<EncounterAttribution | undefined>;
export const READ_ENCOUNTER_ATTRIBUTION = Symbol('content.readEncounterAttribution');
/**
 * The play level of one exact revision, derived from its stored document (D-192). A Reel, a revision the
 * review gate holds and one that does not exist read as `plain`. Shared content only: it says nothing
 * of the reader, and it is read at a projection, not served to a client.
 */
export type ReadPlayLevel = (scope: PersonalScopeTx, ref: EncounterRef) => Promise<PlayLevel>;
export const READ_PLAY_LEVEL = Symbol('content.readPlayLevel');
/** Current-head authority for one-time Supply binding, separate from legacy historical reads.
 * Personal root first; locks all existing asset rows SHARE in UUID order and holds them to commit.
 * Missing/withdrawn/corrected/unsupported references have no encounter. Counters are Content-owned
 * and increase on actual status/current revision changes, including withdrawal/re-admission.
 */
export type LockCurrentEncounters = (
  scope: PersonalScopeTx,
  query: { readonly refs: readonly EncounterRef[]; readonly capabilities: unknown },
) => Promise<
  readonly {
    readonly ref: EncounterRef;
    readonly availabilityRevision: number;
    readonly changedAt: string;
    readonly encounter?: EncounterSnapshot;
  }[]
>;
export const LOCK_CURRENT_ENCOUNTERS = Symbol('content.lockCurrentEncounters');
