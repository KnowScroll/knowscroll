import { MATERIAL_CHANGE_WITH_UNIVERSE, type MaterialGeographyChange } from '@knowscroll/backend/modules/geography';
import type { PlannerMaterialChange } from '@knowscroll/backend/modules/planner';
import { PLANNER_MATERIAL_CHANGE } from '@knowscroll/backend/modules/planner';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  projectEncounterActivityQueue,
  PROJECT_ENCOUNTER_ACTIVITY,
  type ProjectEncounterActivity,
  applyActionEvidenceQueue,
  projectScrollReadingQueue,
  type ApplyActionEvidence,
  type ProjectScrollReading,
} from '@knowscroll/backend/modules/evidence';
import {
  APPLY_ACTION_EVIDENCE,
  PROJECT_SCROLL_READING,
  evidenceProviders,
  activityProviders,
} from '@knowscroll/backend/modules/evidence/nest-providers';
import { ENQUEUE_JOB, LOG_EVENT, WITH_PERSONAL_SCOPE } from '../tokens.js';
import { ACTIVITY_CONTEXT_EFFECT } from '@knowscroll/backend/modules/personal-context';

const PERSONAL_MATERIAL_CHANGE = Symbol('personal.materialChange');

export const materialChangeWiring: Provider[] = [
  {
    provide: PERSONAL_MATERIAL_CHANGE,
    inject: [PLANNER_MATERIAL_CHANGE, MATERIAL_CHANGE_WITH_UNIVERSE],
    useFactory:
      (planner: PlannerMaterialChange, geography: MaterialGeographyChange): MaterialGeographyChange =>
      async (cap, input) => {
        // Both real owners share the Evidence-issued original-generation capability and revision.
        await planner(cap, input);
        await geography(cap, input);
      },
  },
];

export const evidenceWiring: Provider[] = [
  ...evidenceProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
  ...activityProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    enqueueJob: ENQUEUE_JOB,
    derivedProjection: ACTIVITY_CONTEXT_EFFECT,
    materialChange: PERSONAL_MATERIAL_CHANGE,
  }),
];

export const evidenceConsumers: FactoryProvider = {
  provide: Symbol('worker.evidenceConsumers'),
  inject: [APPLY_ACTION_EVIDENCE, PROJECT_SCROLL_READING, PROJECT_ENCOUNTER_ACTIVITY, LOG_EVENT],
  useFactory: (
    applyActionEvidence: ApplyActionEvidence,
    projectScrollReading: ProjectScrollReading,
    projectActivity: ProjectEncounterActivity,
    logEvent: LogEvent,
  ): readonly JobConsumer<unknown>[] => [
    jobConsumer(applyActionEvidenceQueue, async (payload) => {
      const result = await applyActionEvidence(payload);
      if (result.kind === 'skipped')
        logEvent('jobs.work_skipped', { queue: applyActionEvidenceQueue.name, reasonCode: result.reason });
    }),
    // After the evidence commit the use case has already sent its disposable hint; the event below
    // is logged after commit, with the outcome and a code, never the observations (D-017).
    jobConsumer(projectScrollReadingQueue, async (payload) => {
      const startedAt = performance.now();
      const result = await projectScrollReading(payload);
      logEvent('evidence.reading_projected', {
        exposureId: payload.exposureId,
        outcome: result.kind,
        durationMs: Math.round(performance.now() - startedAt),
        ...(result.kind === 'skipped' ? { reasonCode: result.reason } : {}),
      });
    }),
    jobConsumer(projectEncounterActivityQueue, async (payload) => {
      await projectActivity(payload);
    }),
  ],
};
