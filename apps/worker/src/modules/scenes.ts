import {
  sceneAppliedProviders,
  sceneProviders,
  formationProviders,
} from '@knowscroll/backend/modules/scenes/nest-providers';
import {
  PROJECT_SCENE,
  BACKFILL_SCENE_LOOKS,
  projectSceneQueue,
  backfillLooksQueue,
  FORMATION_PRESENTATIONS,
  expireFormationQueue,
  recoverFormationQueue,
  type BackfillSceneLooks,
  type FormationUseCases,
  type ProjectScene,
} from '@knowscroll/backend/modules/scenes';
import { REFRESH_VISIT_PUBLICATION, type RefreshVisitPublication } from '@knowscroll/backend/modules/social';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { ENQUEUE_JOB, DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, PG_BOSS } from '../tokens.js';

export const sceneWiring: Provider[] = [
  ...sceneAppliedProviders({ enqueueJob: ENQUEUE_JOB }),
  ...sceneProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, logEvent: LOG_EVENT }),
  ...formationProviders({ database: DATABASE, boss: PG_BOSS, withPersonalScope: WITH_PERSONAL_SCOPE }),
];

export const formationConsumers: FactoryProvider = {
  provide: Symbol('worker.formationConsumers'),
  inject: [FORMATION_PRESENTATIONS],
  useFactory: (formation: FormationUseCases): readonly JobConsumer<unknown>[] => [
    jobConsumer(expireFormationQueue, async (job) => formation.expire(job)),
    jobConsumer(recoverFormationQueue, async (job) => {
      await formation.recover(job);
    }),
  ],
};

export const sceneConsumers: FactoryProvider = {
  provide: Symbol('worker.sceneConsumers'),
  inject: [PROJECT_SCENE, BACKFILL_SCENE_LOOKS, REFRESH_VISIT_PUBLICATION, LOG_EVENT],
  useFactory: (
    projectScene: ProjectScene,
    backfillLooks: BackfillSceneLooks,
    refreshVisit: RefreshVisitPublication,
    logEvent: LogEvent,
  ): readonly JobConsumer<unknown>[] => [
    // After a projection, friends who may visit see what it drew: the published copy is redrawn in its
    // own transaction (D-047). A universe that shares nothing is a no-op, and a failure retries the
    // job, which re-projects nothing.
    jobConsumer(projectSceneQueue, async (payload) => {
      await projectScene(payload);
      await refreshVisit({ universeId: payload.universeId, privacyEpoch: payload.privacyEpoch });
    }),
    // Worlds projected before looks existed get theirs; nothing already stored moves (D-102).
    jobConsumer(backfillLooksQueue, async (payload) => {
      const { assigned } = await backfillLooks(payload);
      logEvent('scenes.looks_backfilled', { count: assigned });
    }),
  ],
};
