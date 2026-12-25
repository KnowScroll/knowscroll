import type { PersonalScopeTx } from '../../identity/public.js';
import type { CoverageAuthority } from '../domain/coverage.js';
import type { EncounterRef, EncounterSnapshot } from '../domain/discovery.js';
import type { UnseenFirst } from '../domain/unseen-first.js';

export {
  COVERAGE_POLICY,
  REEL_COVERAGE_POLICY,
  CoverageCommandSchema,
  CoverageMappingSchema,
  CoverageAuthoritySchema,
} from '../domain/coverage.js';
export type { CoverageAuthority, CoverageCommand, CoverageMapping, CoverageRef } from '../domain/coverage.js';
export type {
  AdmitCoverage,
  CoverageHead,
  CoverageRead,
  ReadAdmittedCoverageMapping,
  LockCurrentCoverageAuthorities,
} from '../application/coverage-ports.js';
export const READ_ADMITTED_COVERAGE_MAPPING = Symbol('content.readAdmittedCoverageMapping');
export const LOCK_CURRENT_COVERAGE_AUTHORITIES = Symbol('content.lockCurrentCoverageAuthorities');
/** Canonical factual facet retrieval only. No text/topic-tag/global discovery fallback.
 * At most100 validated rows plus a key-only lookahead; incomplete selection is explicit. */
export interface RegionEncounterCandidate {
  readonly encounter: EncounterSnapshot;
  readonly coverage: CoverageAuthority;
}
export interface RegionEncounterQuery {
  readonly topicId: string;
  readonly facetId: string;
  readonly truthStatus: 'factual';
  readonly capabilities: unknown;
  readonly expected?: EncounterRef;
  /**
   * Policy v2 (D-408): order the place's bindings with the explanations the person has not met first, so a place with more
   * than 100 bindings does not show only what they have met. Nothing is left out, and the place's own order follows. An
   * `expected` encounter is read whatever the list says.
   */
  readonly unseenFirst?: UnseenFirst;
}
export type ReadRegionEncounterCandidates = (
  scope: PersonalScopeTx,
  query: RegionEncounterQuery,
) => Promise<
  | { readonly kind: 'read'; readonly candidates: readonly RegionEncounterCandidate[]; readonly hasMore: boolean }
  | { readonly kind: 'unsupported' }
>;
/** Holds exact current asset + canonical mapping SHARE fences until personal commit. */
export type LockRegionEncounterCandidates = (
  scope: PersonalScopeTx,
  query: Omit<RegionEncounterQuery, 'expected' | 'unseenFirst'> & {
    readonly candidates: readonly {
      readonly ref: EncounterRef;
      readonly coverage: CoverageAuthority;
    }[];
  },
) => Promise<boolean>;
export const READ_REGION_ENCOUNTER_CANDIDATES = Symbol('content.readRegionEncounterCandidates');
export const LOCK_REGION_ENCOUNTER_CANDIDATES = Symbol('content.lockRegionEncounterCandidates');
