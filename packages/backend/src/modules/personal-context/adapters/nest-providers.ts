import {
  CLEAR_COVERAGE_DIRTY,
  MARK_COVERAGE_DIRTY,
  READ_COVERAGE_DIRTY,
  READ_COVERAGE_INPUTS,
  READ_FACET_FIRST_READS,
} from '../public.js';
import { readCoverageInputs } from './coverage-inputs.js';
import { readFacetFirstReads } from './coverage-first-reads.js';
import { clearCoverageDirty, markCoverageDirty, readCoverageDirty } from './coverage-dirty.js';
import {
  CHECK_COVERAGE_EVIDENCE,
  CHECK_RECORDING_COVERAGE_EVIDENCE,
  type CheckCoverageEvidence,
  type CheckRecordingCoverageEvidence,
} from '../../evidence/public.js';
import {
  READ_ADMITTED_COVERAGE_MAPPING,
  LOCK_CURRENT_COVERAGE_AUTHORITIES,
  type ReadAdmittedCoverageMapping,
  type LockCurrentCoverageAuthorities,
} from '../../content/public.js';
import { makeReadTrustedCoverage } from './read-coverage.js';
import { makeCoverageActivityContextEffect } from './activity-effect.js';
import { READ_TRUSTED_COVERAGE } from '../public.js';
import {
  READ_ACTIVITY_STATISTICS,
  READ_INTEREST_ROLLUPS,
  READ_OBSERVATION_TAIL,
  READ_RECENT_TOPIC_IDS,
  READ_TOP_INTEREST_TOPICS,
  type ReadInterestRollups,
  type ReadRecentTopicIds,
  type ReadActivityStatistics,
  type ReadObservationTail,
  type ReadTopInterestTopics,
} from '../../evidence/public.js';
import type { ReadInterestContext } from '../../composer/public.js';
import { makeReadInterestContext } from '../application/read-interest-context.js';
import { READ_ROUTING_HISTORY, type ReadRoutingHistory } from '../../experience/public.js';
import { formatFit, interest } from '../domain/context.js';
import { makeReadExplorationSnapshot } from '../application/read-snapshot.js';
import { makeReadComposerContext } from '../application/read-composer-context.js';
import type { ReadCurrentPlan, ReadExplorationSnapshot } from '../application/ports.js';
import {
  APPLY_PROJECTED_ENCOUNTER,
  READ_EXPLORATION_SNAPSHOT,
  ACTIVITY_CONTEXT_EFFECT,
  READ_RECENT_CONTEXT_TOPICS,
  READ_COMPOSER_CONTEXT,
  READ_INTEREST_CONTEXT,
  READ_TOPIC_UNITS,
} from '../public.js';
import { applyProjectedEncounter, readContextRevision, readStructure, readTopicUnits } from './postgres-store.js';
/**
 * `readCurrentPlan` optionally names the token of the Planner's plan reader. When given, Composer's
 * prepared context carries the person's current plan; the Planner stays the only owner of plans.
 */
export function personalContextProviders(tokens: { readonly readCurrentPlan?: symbol } = {}) {
  return [
    { provide: READ_COVERAGE_INPUTS, inject: [], useFactory: () => readCoverageInputs },
    { provide: READ_FACET_FIRST_READS, inject: [], useFactory: () => readFacetFirstReads },
    { provide: READ_COVERAGE_DIRTY, inject: [], useFactory: () => readCoverageDirty },
    { provide: CLEAR_COVERAGE_DIRTY, inject: [], useFactory: () => clearCoverageDirty },
    { provide: MARK_COVERAGE_DIRTY, inject: [], useFactory: () => markCoverageDirty },
    {
      provide: READ_COMPOSER_CONTEXT,
      inject: [READ_EXPLORATION_SNAPSHOT, ...(tokens.readCurrentPlan ? [tokens.readCurrentPlan] : [])],
      useFactory: (read: ReadExplorationSnapshot, readCurrentPlan?: ReadCurrentPlan) =>
        makeReadComposerContext(read, readCurrentPlan),
    },
    {
      provide: READ_INTEREST_CONTEXT,
      inject: [
        READ_TOP_INTEREST_TOPICS,
        READ_INTEREST_ROLLUPS,
        ...(tokens.readCurrentPlan ? [tokens.readCurrentPlan] : []),
      ],
      useFactory: (
        readTop: ReadTopInterestTopics,
        readRollups: ReadInterestRollups,
        readCurrentPlan?: ReadCurrentPlan,
      ): ReadInterestContext =>
        makeReadInterestContext({ readTop, readRollups, ...(readCurrentPlan ? { readCurrentPlan } : {}) }),
    },
    {
      provide: READ_RECENT_CONTEXT_TOPICS,
      inject: [READ_RECENT_TOPIC_IDS],
      useFactory: (read: ReadRecentTopicIds) => read,
    },
    {
      provide: ACTIVITY_CONTEXT_EFFECT,
      inject: [
        CHECK_COVERAGE_EVIDENCE,
        CHECK_RECORDING_COVERAGE_EVIDENCE,
        READ_ADMITTED_COVERAGE_MAPPING,
        LOCK_CURRENT_COVERAGE_AUTHORITIES,
      ],
      useFactory: (
        checkEvidence: CheckCoverageEvidence,
        checkRecordingEvidence: CheckRecordingCoverageEvidence,
        readMapping: ReadAdmittedCoverageMapping,
        lockAuthorities: LockCurrentCoverageAuthorities,
      ) => makeCoverageActivityContextEffect({ checkEvidence, checkRecordingEvidence, readMapping, lockAuthorities }),
    },
    {
      provide: READ_TRUSTED_COVERAGE,
      inject: [
        CHECK_COVERAGE_EVIDENCE,
        CHECK_RECORDING_COVERAGE_EVIDENCE,
        READ_ADMITTED_COVERAGE_MAPPING,
        LOCK_CURRENT_COVERAGE_AUTHORITIES,
      ],
      useFactory: (
        checkEvidence: CheckCoverageEvidence,
        checkRecordingEvidence: CheckRecordingCoverageEvidence,
        readMapping: ReadAdmittedCoverageMapping,
        lockAuthorities: LockCurrentCoverageAuthorities,
      ) => makeReadTrustedCoverage({ checkEvidence, checkRecordingEvidence, readMapping, lockAuthorities }),
    },
    { provide: APPLY_PROJECTED_ENCOUNTER, inject: [], useFactory: () => applyProjectedEncounter },
    { provide: READ_TOPIC_UNITS, inject: [], useFactory: () => readTopicUnits },
    {
      provide: READ_EXPLORATION_SNAPSHOT,
      inject: [READ_ACTIVITY_STATISTICS, READ_ROUTING_HISTORY, READ_OBSERVATION_TAIL],
      useFactory: (
        readStatistics: ReadActivityStatistics,
        readHistory: ReadRoutingHistory,
        readTail: ReadObservationTail,
      ) =>
        makeReadExplorationSnapshot({
          apply: applyProjectedEncounter,
          readRevision: readContextRevision,
          readStructure,
          readTopics: async (scope, topicIds, evaluatedAt) =>
            (await readStatistics(scope, { topicIds, evaluatedAt })).map((t) => ({
              ...t,
              statisticsAvailability: 'available' as const,
              interest: interest(t.activity),
              formats: t.formats.map((f) => ({ ...f, fit: formatFit(f.qualified, f.measured) })),
            })),
          readRouting: async (scope, q) => {
            const r = await readHistory(scope, {
              evaluatedAt: q.evaluatedAt,
              candidates: q.candidates,
              candidateAssetIds: q.candidateAssetIds ?? [],
            });
            return r;
          },
          readProvisional: readTail,
        }),
    },
  ];
}
export { applyProjectedEncounter, readContextRevision, readStructure, readTopicUnits } from './postgres-store.js';
export { activityContextEffect } from './activity-effect.js';
export { waitingUniversesReaderFor } from './coverage-waiting.js';
export { reconcileCoverageDirty, type CoverageReconciliation } from './coverage-reconcile.js';
