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
import {
  geographyProviders,
  cartographerWorkerProviders,
  quietSweepProviders,
} from '@knowscroll/backend/modules/geography/nest-providers';
import {
  GEOGRAPHY_MATERIAL_CHANGE,
  RUN_CARTOGRAPHER,
  PUBLISH_GEOGRAPHY_DELTA,
  SETTLE_QUIET,
  SWEEP_QUIET,
  BACKFILL_GROUPS,
  backfillGroupsQueue,
  cartographyQueue,
  publishDeltaQueue,
  settleQuietQueue,
  sweepQuietQueue,
  type MaterialGeographyChange,
  type RunCartographer,
  type PublishGeographyDelta,
  type SettleQuiet,
  type SweepQuiet,
  type BackfillGroups,
} from '@knowscroll/backend/modules/geography';
import type { PlannerMaterialChange } from '@knowscroll/backend/modules/planner';
import { identityScopeOwnerProviders } from '@knowscroll/backend/modules/identity/nest-providers';
import { REFRESH_VISIT_PUBLICATION, type RefreshVisitPublication } from '@knowscroll/backend/modules/social';
import { socialPeopleProviders, visitRefreshProviders } from '@knowscroll/backend/modules/social/nest-providers';
import {
  engineLifecycleProviders,
  engineStandingProviders,
  readNoticeSubjects,
  roomsFeedProviders,
  roomsPurgeProviders,
  roomsRecordingOwnerProviders,
  roomsReelFeedProviders,
  roomsWorkerProviders,
} from '@knowscroll/backend/modules/rooms/nest-providers';
import { noticesProviders } from '@knowscroll/backend/modules/notices/nest-providers';
import {
  REFRESH_MATCHMAKER_INPUTS,
  RUN_FORCE_ROOM,
  RUN_NIGHTLY,
  RUN_SETTLE,
  RUN_WRITE_ROOM,
  SWEEP_MATCHMAKER_INPUTS,
  forceRoomQueue,
  matchQueue,
  refreshInputsQueue,
  settleQueue,
  sweepInputsQueue,
  writeRoomQueue,
  type ForceRoom,
  type Nightly,
  type RefreshInputs,
  type Settle,
  type SweepInputs,
  type WriteRoom,
} from '@knowscroll/backend/modules/matchmaker';
import {
  matchmakerLifecycleProviders,
  matchmakerWorkerProviders,
} from '@knowscroll/backend/modules/matchmaker/nest-providers';
import { READ_NOTICE_SUBJECTS } from '@knowscroll/backend/modules/notices';
import {
  CONTRIBUTE_AS_INHABITANT,
  DECIDE_CAST,
  DECIDE_SCENE,
  PURGE_ROOM,
  RUN_CAST_PASS,
  RUN_FEED_HEARTBEAT,
  RUN_REEL_FEED,
  RUN_SCENE_PASS,
  SUMMARISE,
  SWEEP_DELETED_ROOMS,
  castDueQueue,
  castPassQueue,
  feedHeartbeatQueue,
  purgeRoomQueue,
  reelFeedQueue,
  sceneDueQueue,
  scenePassQueue,
  summariseQueue,
  sweepDeletedRoomsQueue,
  contributeQueue,
  type ContributeAsInhabitant,
  type DecideCast,
  type DecideScene,
  type PurgeRoom,
  type RunCastPass,
  type RunFeedHeartbeat,
  type RunReelFeed,
  type RunScenePass,
  type Summarise,
  type SweepDeletedRooms,
} from '@knowscroll/backend/modules/rooms';
import {
  askOrderAudienceProviders,
  quickAnswerProviders,
  quickAnswerPurgeProviders,
  supplyProviders,
  supplyRecordingOwnerProviders,
} from '@knowscroll/backend/modules/supply/nest-providers';
import { threadGuestProviders } from '@knowscroll/backend/modules/social/nest-providers';
import {
  orderAudienceProviders,
  scenarioWorkerProviders,
  scenariosRecordingOwnerProviders,
} from '@knowscroll/backend/modules/scenarios/nest-providers';
import {
  CHECK_ASSET_AUDIENCE,
  READ_ASK_ORDER_AUDIENCE,
  READ_ORDER_AUDIENCE,
  type CheckAssetAudience,
} from '@knowscroll/backend/modules/content';
import {
  resolveBranchesQueue,
  suggestDraftQueue,
  writeAnswerQueue,
  RESOLVE_SCENARIO_BRANCHES,
  SUGGEST_SCENARIO_DRAFT,
  WRITE_SCENARIO_ANSWER,
  type ResolveSummary,
  type SuggestStep,
  type WriteAnswerStep,
} from '@knowscroll/backend/modules/scenarios';
import {
  answerQuickAnswerQueue,
  purgeQuickAnswersQueue,
  resolveSupplyQueue,
  ANSWER_QUICK_ANSWER,
  PURGE_QUICK_ANSWERS,
  RECORD_GAP_SIGNALS,
  RESOLVE_CONTENT_REQUEST,
  type AnswerQuickAnswerUseCase,
  type PurgeQuickAnswers,
  type ResolveRequest,
} from '@knowscroll/backend/modules/supply';
import {
  plannerReadProviders,
  plannerRequestProviders,
  plannerWorkerProviders,
} from '@knowscroll/backend/modules/planner/nest-providers';
import {
  PLANNER_MATERIAL_CHANGE,
  READ_CURRENT_PLAN,
  RUN_PLANNER,
  plannerQueue,
  type RunPlanner,
} from '@knowscroll/backend/modules/planner';
import type { Provider } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import {
  eraseCurrentAccount,
  eraseCurrentExploration,
  exportCurrentPerson,
} from '@knowscroll/backend/erasure-registry';
import {
  clearExplorationFor,
  dataExportFor,
  deleteAccountFor,
} from '@knowscroll/backend/modules/identity/nest-providers';
import { clearReasoning } from '@knowscroll/backend/reasoning/nest-providers';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  catalogueProviders,
  contentProviders,
  libraryPassageProviders,
  madeToOrderProviders,
  reelOrderProviders,
  scrollProductionSenderProviders,
} from '@knowscroll/backend/modules/content/nest-providers';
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
import {
  coverOutcomesPruneProviders,
  experienceBufferSourceProviders,
  experienceEvidenceReadProviders,
} from '@knowscroll/backend/modules/experience/nest-providers';
import {
  PRUNE_COVER_OUTCOMES,
  pruneCoverOutcomesQueue,
  type PruneCoverOutcomes,
} from '@knowscroll/backend/modules/experience';
import {
  PREPARE_COMPOSER_BUFFER,
  PRUNE_COMPOSER_DECISIONS,
  prepareBufferQueue,
  pruneDecisionsQueue,
  type PrepareBuffer,
  type PruneDecisions,
} from '@knowscroll/backend/modules/composer';
import {
  composerBufferWorkerProviders,
  composerRecordingProviders,
  composerPruneProviders,
  composerRecordingOwnerProviders,
} from '@knowscroll/backend/modules/composer/nest-providers';
import {
  SWEEP_SIGN_IN_RECORDS,
  sweepSignInRecordsQueue,
  type SweepSignInRecords,
} from '@knowscroll/backend/modules/identity';
import { identitySweepProviders } from '@knowscroll/backend/modules/identity/nest-providers';
import { PURGE_REPORTS, purgeReportsQueue, type PurgeReports } from '@knowscroll/backend/modules/feedback';
import { feedbackPurgeProviders } from '@knowscroll/backend/modules/feedback/nest-providers';
import { RUN_WATCHDOG, watchdogQueue, type RunWatchdog } from '@knowscroll/backend/modules/operator';
import { watchdogProviders } from '@knowscroll/backend/modules/operator/nest-providers';
import {
  PRODUCTION_REASONING_HARNESS,
  ANTHROPIC_PRODUCTION_REASONING_HARNESS,
  PURGE_EXPIRED_REQUESTS,
  RECORDING_REASONING_HARNESS,
  SWEEP_DISPATCHED_ATTEMPTS,
  WITH_PRODUCTION_SCOPE,
  purgeExpiredRequestsQueue,
  sweepDispatchedAttemptsQueue,
  type ProductionReasoningHarness,
  type PurgeExpiredRequests,
  type SweepDispatchedAttempts,
  type WithProductionScope,
} from '@knowscroll/backend/reasoning';
import { reasoningPurgeProviders, reasoningSweepProviders } from '@knowscroll/backend/reasoning/nest-providers';
import { scrollProductionConsumers } from './production-jobs.js';
import { gapLoopConsumers } from './growth-jobs.js';
import { releasePolicyConsumers } from './release-policy-jobs.js';
import { topicGrowthConsumers } from './topic-growth-jobs.js';
import {
  ENQUEUE_JOB,
  DATABASE,
  JOB_CONSUMERS,
  LOG_EVENT,
  WITH_PERSONAL_SCOPE,
  WORKER_CONFIG,
  PG_BOSS,
} from './tokens.js';
import { accountPrivacyConsumers, clearExplorationConsumers } from './privacy.js';
import { personalContextProviders } from '@knowscroll/backend/modules/personal-context/nest-providers';
import { ACTIVITY_CONTEXT_EFFECT } from '@knowscroll/backend/modules/personal-context';

/**
 * The worker's explicit consumer registry: every queue this process claims work from and the use
 * case that handles it. Nothing is discovered by decorators or scanning.
 */
const PERSONAL_MATERIAL_CHANGE = Symbol('personal.materialChange');
export const jobWiring: Provider[] = [
  ...sceneAppliedProviders({ enqueueJob: ENQUEUE_JOB }),
  ...sceneProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, logEvent: LOG_EVENT }),
  ...formationProviders({ database: DATABASE, boss: PG_BOSS, withPersonalScope: WITH_PERSONAL_SCOPE }),
  ...geographyProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
  ...visitRefreshProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  // An AI inhabitant answers a member's ask through the recording-aware personal harness (D-270); it reads people and content only.
  ...socialPeopleProviders(),
  ...roomsRecordingOwnerProviders(),
  // A scene's last line asks a person in by name and leaves them a notice: the worker records it through the same notices as the API.
  { provide: READ_NOTICE_SUBJECTS, useValue: readNoticeSubjects },
  ...noticesProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  ...roomsWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    workerConfig: WORKER_CONFIG,
    enqueueJob: ENQUEUE_JOB,
  }),
  // Residents' finds about library assets and the room's memory, on a heartbeat (v3 R-8, D-248). They read the library's prose.
  ...libraryPassageProviders({ database: DATABASE }),
  ...roomsFeedProviders({ database: DATABASE, workerConfig: WORKER_CONFIG }),
  // A deleted private room's rows, and the sweep that finds a deleted room nobody queued (#963). Database only: no model, no person.
  ...roomsPurgeProviders({ database: DATABASE, boss: PG_BOSS, logEvent: LOG_EVENT }),
  // The Reel queue (#966): cutroom-v2's order port, bound only where the worker holds the engine's address and token (it is `null` elsewhere),
  // and the feed over it. The token is read here and in no other process.
  ...reelOrderProviders({ database: DATABASE, workerConfig: WORKER_CONFIG, logEvent: LOG_EVENT }),
  ...roomsReelFeedProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  // Matching (v6 5.3): each opted-in person's inputs are refreshed inside their own scope, and a nightly pass groups them. The pass asks
  // Rooms how many engine rooms a person is in, in that person's own scope, so it binds Rooms' standing read.
  ...engineStandingProviders(),
  ...matchmakerWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
  }),
  // An engine room's life (v6 5.3): the nightly pass queues a room to be written for each group, one model call writes it, invitations
  // open it at two yeses, and the settle tops it up, rests it and deletes it. Rooms' lifecycle and writer are bound here; the writer
  // is called only where the worker holds the rooms grant.
  ...engineLifecycleProviders({
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
    enqueueJob: ENQUEUE_JOB,
  }),
  ...matchmakerLifecycleProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
  }),
  ...cartographerWorkerProviders({ workerConfig: WORKER_CONFIG }),
  ...quietSweepProviders({ database: DATABASE, boss: PG_BOSS, workerConfig: WORKER_CONFIG }),
  {
    provide: PERSONAL_MATERIAL_CHANGE,
    inject: [PLANNER_MATERIAL_CHANGE, GEOGRAPHY_MATERIAL_CHANGE],
    useFactory:
      (planner: PlannerMaterialChange, geography: MaterialGeographyChange): MaterialGeographyChange =>
      async (cap, input) => {
        // Both real owners share the Evidence-issued original-generation capability and revision.
        await planner(cap, input);
        await geography(cap, input);
      },
  },
  ...identityScopeOwnerProviders(),
  // The worker's resolver matches free-text asks and places a question asked from a Scroll through the recording-aware
  // harness, at the person's recording generation (D-264, D-270).
  ...supplyProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    enqueueJob: ENQUEUE_JOB,
    config: WORKER_CONFIG,
    recordingHarness: RECORDING_REASONING_HARNESS,
    logEvent: LOG_EVENT,
  }),
  ...supplyRecordingOwnerProviders(),
  // Quick answers (D-253): the worker writes each one through the recording-aware harness and purges them after a day.
  ...quickAnswerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    enqueueJob: ENQUEUE_JOB,
    config: WORKER_CONFIG,
    harness: RECORDING_REASONING_HARNESS,
  }),
  ...quickAnswerPurgeProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  ...plannerRequestProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
  ...plannerWorkerProviders({ workerConfig: WORKER_CONFIG }),
  ...plannerReadProviders(),
  ...experienceEvidenceReadProviders(),
  ...experienceBufferSourceProviders(),
  // The worker persists decisions and ranks; it exposes no operator read of them.
  // A buffer's decision that shows content running out records it in the same transaction, for the gap loop (#674, D-414).
  ...composerRecordingProviders({ isOperator: () => false }, WORKER_CONFIG, RECORD_GAP_SIGNALS, LOG_EVENT),
  ...composerBufferWorkerProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, workerConfig: WORKER_CONFIG }),
  // Expired decisions nothing holds are physically deleted on a schedule, in bounded batches (#674).
  ...composerPruneProviders({ database: DATABASE, withPersonalScope: WITH_PERSONAL_SCOPE }),
  // Cover outcomes past their 30-day life are physically deleted on a schedule, in bounded batches (#748).
  ...coverOutcomesPruneProviders({ database: DATABASE, withPersonalScope: WITH_PERSONAL_SCOPE }),
  // Jev runs on the recording-aware harness; its owner check asks Experience whether the exposure was activated (D-270).
  ...composerRecordingOwnerProviders(),
  ...contentProviders(),
  // The topic catalogue (D-419): data in Postgres, read by every module that names a topic.
  ...catalogueProviders({ database: DATABASE }),
  ...madeToOrderProviders({ database: DATABASE, orderAudiences: [READ_ORDER_AUDIENCE, READ_ASK_ORDER_AUDIENCE] }),
  ...scrollProductionSenderProviders({ boss: PG_BOSS }),
  // Scenarios (D-049): the planner answers a draft, and a sweep binds branches to their Scrolls.
  ...threadGuestProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, database: DATABASE }),
  // Who may reach a branch's Scroll, so the data export keeps a title only for those still in its thread.
  ...orderAudienceProviders({ database: DATABASE }),
  ...askOrderAudienceProviders({ database: DATABASE }),
  // The planner step and the short-answer writer run on the recording-aware harness (D-270).
  ...scenarioWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    harness: RECORDING_REASONING_HARNESS,
    config: WORKER_CONFIG,
  }),
  ...scenariosRecordingOwnerProviders(),
  // Same required PC-owned Composer adapter as the API; no legacy prepared-input binding.
  ...personalContextProviders({ readCurrentPlan: READ_CURRENT_PLAN }),
  ...evidenceProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
  ...activityProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    enqueueJob: ENQUEUE_JOB,
    derivedProjection: ACTIVITY_CONTEXT_EFFECT,
    materialChange: PERSONAL_MATERIAL_CHANGE,
  }),
  ...identitySweepProviders({ database: DATABASE }),
  ...feedbackPurgeProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  ...watchdogProviders({ database: DATABASE }),
  ...reasoningPurgeProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  ...reasoningSweepProviders({ database: DATABASE, logEvent: LOG_EVENT, workerConfig: WORKER_CONFIG }),
  {
    provide: JOB_CONSUMERS,
    inject: [
      PROJECT_SCENE,
      BACKFILL_SCENE_LOOKS,
      REFRESH_VISIT_PUBLICATION,
      FORMATION_PRESENTATIONS,
      RUN_CARTOGRAPHER,
      PUBLISH_GEOGRAPHY_DELTA,
      SETTLE_QUIET,
      SWEEP_QUIET,
      BACKFILL_GROUPS,
      RESOLVE_CONTENT_REQUEST,
      ANSWER_QUICK_ANSWER,
      PURGE_QUICK_ANSWERS,
      SUGGEST_SCENARIO_DRAFT,
      WRITE_SCENARIO_ANSWER,
      RESOLVE_SCENARIO_BRANCHES,
      CHECK_ASSET_AUDIENCE,
      RUN_PLANNER,
      PREPARE_COMPOSER_BUFFER,
      PRUNE_COMPOSER_DECISIONS,
      PRUNE_COVER_OUTCOMES,
      CONTRIBUTE_AS_INHABITANT,
      DECIDE_CAST,
      RUN_CAST_PASS,
      DECIDE_SCENE,
      RUN_SCENE_PASS,
      SUMMARISE,
      PURGE_ROOM,
      SWEEP_DELETED_ROOMS,
      REFRESH_MATCHMAKER_INPUTS,
      SWEEP_MATCHMAKER_INPUTS,
      RUN_NIGHTLY,
      RUN_WRITE_ROOM,
      RUN_SETTLE,
      RUN_FORCE_ROOM,
      APPLY_ACTION_EVIDENCE,
      PROJECT_SCROLL_READING,
      PROJECT_ENCOUNTER_ACTIVITY,
      SWEEP_SIGN_IN_RECORDS,
      PURGE_EXPIRED_REQUESTS,
      SWEEP_DISPATCHED_ATTEMPTS,
      PURGE_REPORTS,
      RUN_WATCHDOG,
      RUN_FEED_HEARTBEAT,
      RUN_REEL_FEED,
      PRODUCTION_REASONING_HARNESS,
      ANTHROPIC_PRODUCTION_REASONING_HARNESS,
      WITH_PRODUCTION_SCOPE,
      LOG_EVENT,
      DATABASE,
      PG_BOSS,
      WORKER_CONFIG,
    ],
    useFactory: (
      projectScene: ProjectScene,
      backfillLooks: BackfillSceneLooks,
      refreshVisit: RefreshVisitPublication,
      formation: FormationUseCases,
      runCartographer: RunCartographer,
      publishDelta: PublishGeographyDelta,
      settleQuiet: SettleQuiet,
      sweepQuiet: SweepQuiet,
      backfillGroups: BackfillGroups,
      resolveRequest: ResolveRequest,
      answerQuickAnswer: AnswerQuickAnswerUseCase,
      purgeQuickAnswers: PurgeQuickAnswers,
      suggestDraft: SuggestStep,
      writeAnswer: WriteAnswerStep,
      resolveBranches: () => Promise<ResolveSummary>,
      audience: CheckAssetAudience,
      runPlanner: RunPlanner,
      prepareBuffer: PrepareBuffer,
      pruneDecisions: PruneDecisions,
      pruneCoverOutcomes: PruneCoverOutcomes,
      contributeAsInhabitant: ContributeAsInhabitant,
      decideCast: DecideCast,
      runCastPass: RunCastPass,
      decideScene: DecideScene,
      runScenePass: RunScenePass,
      summarise: Summarise,
      purgeRoom: PurgeRoom,
      sweepDeletedRooms: SweepDeletedRooms,
      refreshMatchmakerInputs: RefreshInputs,
      sweepMatchmakerInputs: SweepInputs,
      runNightly: Nightly,
      writeRoom: WriteRoom,
      settle: Settle,
      forceRoom: ForceRoom,
      applyActionEvidence: ApplyActionEvidence,
      projectScrollReading: ProjectScrollReading,
      projectActivity: ProjectEncounterActivity,
      sweepSignInRecords: SweepSignInRecords,
      purgeExpiredRequests: PurgeExpiredRequests,
      sweepDispatchedAttempts: SweepDispatchedAttempts,
      purgeReports: PurgeReports,
      runWatchdog: RunWatchdog,
      runFeedHeartbeat: RunFeedHeartbeat,
      runReelFeed: RunReelFeed | null,
      productionHarness: ProductionReasoningHarness,
      anthropicHarness: ProductionReasoningHarness | null,
      withProductionScope: WithProductionScope,
      logEvent: LogEvent,
      db: Kysely<Database>,
      boss: ReturnType<typeof createBoss>,
      config: WorkerConfig,
    ): readonly JobConsumer<unknown>[] => [
      jobConsumer(expireFormationQueue, async (job) => formation.expire(job)),
      jobConsumer(recoverFormationQueue, async (job) => {
        await formation.recover(job);
      }),
      ...scrollProductionConsumers({
        config,
        db,
        boss,
        harness: productionHarness,
        ...(anthropicHarness === null ? {} : { anthropicHarness }),
        withScope: withProductionScope,
        logEvent,
      }),
      // The gap loop (#674, D-414): the scan of the library for holes (SQL only) and the brief job, which proposes recipes within the
      // growth cap, held for review. Both do nothing while KS_SUPPLY_GROWTH_ENABLED is off.
      ...gapLoopConsumers({ config, db, boss, harness: productionHarness, withScope: withProductionScope, logEvent }),
      // The release policy's sweep (D-418): shared content only, on every worker, and a no-op until KS_CONTENT_AUTO_RELEASE_ENABLED=1.
      ...releasePolicyConsumers({ config, db, logEvent }),
      // Topic growth (#674, D-422): candidate pages found by code, a place proposed for one, admitted by code as a topic that is not servable
      // until the library has supply for it. Part of the gap loop's switch and its own; does nothing while either is off.
      ...topicGrowthConsumers({ config, db, harness: productionHarness, withScope: withProductionScope, logEvent }),
      ...clearExplorationConsumers(
        clearExplorationFor(db, boss, {
          reasoning: clearReasoning,
          // The imported current runner alone verifies and brands the exact owner lifecycle.
          eraseCore: eraseCurrentExploration,
          lockTimeoutMs: config.scopeLockTimeoutMs,
        }),
      ),
      ...accountPrivacyConsumers(
        {
          deletion: deleteAccountFor(db, boss, {
            eraseAccountData: eraseCurrentAccount,
            lockTimeoutMs: config.scopeLockTimeoutMs,
          }),
          exports: dataExportFor(db, boss, {
            gather: (scope, person) => exportCurrentPerson(scope, person, audience),
            lockTimeoutMs: config.scopeLockTimeoutMs,
          }),
        },
        logEvent,
      ),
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
      jobConsumer(cartographyQueue, async (payload, delivery) => {
        await runCartographer(payload, delivery.signal);
      }),
      jobConsumer(publishDeltaQueue, async (payload) => {
        await publishDelta(payload);
      }),
      // Every 15 minutes: universes with a place due to go quiet are handed to a settle (D-104).
      jobConsumer(sweepQuietQueue, async () => {
        const { handedOver } = await sweepQuiet();
        if (handedOver > 0) logEvent('geography.quiet_swept', { count: handedOver });
      }),
      // Rules only, no model: a place whose newest support is over 30 days old goes quiet (D-104).
      jobConsumer(settleQuietQueue, async (payload) => {
        const { outcome, changed } = await settleQuiet(payload);
        logEvent('geography.quiet_settled', { outcome, count: changed });
      }),
      // Stars that formed before groups existed are grouped at once, by code alone, when the operator asks (#871).
      jobConsumer(backfillGroupsQueue, async (payload) => {
        const { grouped } = await backfillGroups(payload);
        logEvent('geography.groups_backfilled', { count: grouped });
      }),
      jobConsumer(resolveSupplyQueue, async (payload, delivery) => {
        await resolveRequest(payload, delivery);
      }),
      // A Quick answer: the writer, its support check and at most one rewrite on the person's own harness, then a hint (D-253).
      jobConsumer(answerQuickAnswerQueue, async (payload, delivery) => {
        await answerQuickAnswer(payload, delivery.signal);
      }),
      // Every ten minutes: Quick answers past their day are erased (logs `supply.quick_answers_purged`).
      jobConsumer(purgeQuickAnswersQueue, async () => {
        await purgeQuickAnswers();
      }),
      jobConsumer(suggestDraftQueue, async (payload, delivery) => {
        await suggestDraft(payload, delivery.signal);
      }),
      jobConsumer(writeAnswerQueue, async (payload, delivery) => {
        await writeAnswer(payload, delivery.signal);
      }),
      // Every minute: preparing branches get their Scroll, the next take, or an honest end; a short answer that
      // took too long is given up on.
      jobConsumer(resolveBranchesQueue, async () => {
        const summary = await resolveBranches();
        logEvent('scenarios.branches_resolved', {
          count: summary.bound + summary.failed + summary.sent + summary.answersEnded,
        });
      }),
      jobConsumer(plannerQueue, async (payload, delivery) => {
        await runPlanner(payload, delivery.signal);
      }),
      jobConsumer(prepareBufferQueue, async (payload, delivery) => {
        const startedAt = performance.now();
        const result = await prepareBuffer(payload, { jobId: delivery.jobId, signal: delivery.signal });
        logEvent('composer.buffer_prepared', {
          outcome: result.kind,
          reasonCode: result.kind === 'skipped' ? result.reason : result.jev,
          count: result.kind === 'prepared' ? result.offers : 0,
          durationMs: Math.round(performance.now() - startedAt),
        });
      }),
      // Every thirty minutes: expired decisions that no offer or buffer holds are deleted, a bounded batch per universe.
      jobConsumer(pruneDecisionsQueue, async () => {
        const { deleted, failed } = await pruneDecisions();
        if (deleted > 0 || failed > 0)
          logEvent('composer.decisions_pruned', { outcome: failed > 0 ? 'partial' : 'complete', count: deleted });
      }),
      // Every thirty minutes: cover outcomes past their 30-day life are deleted, a bounded batch per universe.
      jobConsumer(pruneCoverOutcomesQueue, async () => {
        const { deleted, failed } = await pruneCoverOutcomes();
        if (deleted > 0 || failed > 0)
          logEvent('experience.cover_outcomes_pruned', {
            outcome: failed > 0 ? 'partial' : 'complete',
            count: deleted,
          });
      }),
      jobConsumer(contributeQueue, async (payload, delivery) => {
        await contributeAsInhabitant(payload, delivery.signal);
      }),
      // Residents speaking on their own are registered only when this worker holds the rooms grant
      // (KS_REASONING_ROOM_ENABLED), so a world that leaves them off keeps the jobs for one that has it (D-162).
      ...(config.reasoning.roomEnabled
        ? [
            jobConsumer(castDueQueue, async (payload) => {
              await decideCast(payload);
            }),
            jobConsumer(castPassQueue, async (payload, delivery) => {
              await runCastPass(payload, delivery.signal);
            }),
            // A person has a room open: may its residents hold a scene or welcome it (v6 5.4)? And the plan and the lines of one.
            jobConsumer(sceneDueQueue, async (payload) => {
              await decideScene(payload);
            }),
            jobConsumer(scenePassQueue, async (payload, delivery) => {
              await runScenePass(payload, delivery.signal);
            }),
            jobConsumer(summariseQueue, async (payload, delivery) => {
              await summarise(payload, delivery.signal);
            }),
          ]
        : []),
      // Residents' look: finds and the room's memory, every ten minutes for a room that has someone in it, only where its own switch is on as well (v3 R-8).
      ...(config.reasoning.roomEnabled && config.reasoning.roomFeedEnabled
        ? [
            jobConsumer(feedHeartbeatQueue, async (_payload, delivery) => {
              await runFeedHeartbeat(delivery.signal, (slug, error) =>
                logEvent('rooms.feed_room_failed', { context: slug, error }),
              );
            }),
          ]
        : []),
      // The Reel queue (#966, v6 5.7): every minute, follow what cutroom-v2 holds, post the Reels made and the failures, and order the oldest
      // queued recipe when the engine holds nothing. Served wherever the worker holds the engine's settings; with the world's switch off
      // it only follows, so a job that was running when the switch was turned off still ends, is published and is posted (and none is left
      // holding the engine for the whole world), and it orders nothing. With the library switch on (#1063, D-517) a turn that ordered nothing for
      // a room gives the oldest library Scroll that has no Reel its Reel, under the library's daily cap, spend cap and takes.
      ...(runReelFeed !== null
        ? [
            jobConsumer(reelFeedQueue, async () => {
              await runReelFeed({
                mayOrder: config.roomReel.enabled,
                libraryMayOrder: config.libraryReel.enabled,
                libraryLimits: {
                  dailyCap: config.libraryReel.dailyCap,
                  spendCapUsd: config.libraryReel.spendCapUsd,
                  takes: config.libraryReel.takes,
                },
              });
            }),
          ]
        : []),
      // A deleted private room's rows, a few hundred at a time (#963). The room is hidden already; this only removes what it held.
      jobConsumer(purgeRoomQueue, async (payload) => {
        await purgeRoom(payload);
      }),
      // Every ten minutes: a deleted room nobody queued a purge for (account deletion deletes one without a job) is handed to one.
      jobConsumer(sweepDeletedRoomsQueue, async () => {
        await sweepDeletedRooms();
      }),
      // Every 30 minutes: opted-in people whose inputs are due are handed to a refresh (v6 5.3). Rules only, no model.
      jobConsumer(sweepInputsQueue, async () => {
        const { handedOver } = await sweepMatchmakerInputs();
        if (handedOver > 0) logEvent('matchmaker.inputs_swept', { count: handedOver });
      }),
      // One person's inputs, copied from their own map inside their own scope while their reading is recorded.
      jobConsumer(refreshInputsQueue, async (payload) => {
        logEvent('matchmaker.inputs_refreshed', { outcome: await refreshMatchmakerInputs(payload) });
      }),
      // Nightly: strangers who read the same thing are grouped, and a room is queued to be written for each of the first groups (v6 5.3).
      jobConsumer(matchQueue, async () => {
        const { considered, dropped, proposed, queued } = await runNightly();
        logEvent('matchmaker.match_ran', { count: proposed, eligible: considered, refused: dropped });
        if (queued > 0) logEvent('matchmaker.rooms_queued', { count: queued });
      }),
      // Every 15 minutes, and after an answer: open, lapse, top up, rest and delete engine rooms. Rules only, no model.
      jobConsumer(settleQueue, async () => {
        const result = await settle();
        for (const [outcome, count] of [
          ['opened', result.opened],
          ['lapsed', result.lapsed],
          ['topped_up', result.toppedUp],
          ['rested', result.rested],
          ['deleted', result.deleted],
        ] as const)
          if (count > 0) logEvent('matchmaker.rooms_settled', { outcome, count });
      }),
      // Writing a room is a model call under the rooms scope, so it is registered only where the worker holds the rooms grant.
      ...(config.reasoning.roomEnabled
        ? [
            jobConsumer(writeRoomQueue, async (payload, delivery) => {
              const outcome = await writeRoom(payload, delivery.signal);
              logEvent('matchmaker.room_written', { outcome: outcome.kind });
            }),
            jobConsumer(forceRoomQueue, async (payload) => {
              const { outcome } = await forceRoom(payload);
              // How many accounts were named, never which: they are people's accounts.
              logEvent('matchmaker.room_forced', { outcome, count: payload.accountIds.length });
            }),
          ]
        : []),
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
      // Every 15 minutes (pg-boss cron, review m12): expired links and long-ended sessions.
      jobConsumer(sweepSignInRecordsQueue, async () => {
        const removed = await sweepSignInRecords();
        logEvent('identity.sign_in_records_swept', { count: removed.links + removed.sessions + removed.exports });
      }),
      // Every 15 minutes: protected request bytes past their retention (logs `reasoning.requests_purged`).
      jobConsumer(purgeExpiredRequestsQueue, async () => {
        await purgeExpiredRequests();
      }),
      // Every 5 minutes: attempts a crash left `dispatched` become `unknown` (logs `reasoning.dispatched_swept`), and
      // personal runs left admitted and idle for hours are closed (logs `reasoning.idle_runs_closed`).
      jobConsumer(sweepDispatchedAttemptsQueue, async () => {
        await sweepDispatchedAttempts();
      }),
      // Once a day: reports about deleted accounts whose 90 days are over (logs `feedback.reports_purged`, D-055).
      jobConsumer(purgeReportsQueue, async () => {
        await purgeReports();
      }),
      // Every hour: the code-only health rules over `ops.watchdog`. An alert is a warn diagnostic with a code, a count and
      // the window; nothing is repaired and no person is named (D-411).
      jobConsumer(watchdogQueue, async () => {
        const { alerts, skipped } = await runWatchdog();
        for (const alert of alerts)
          logEvent('watchdog.alert', {
            reasonCode: alert.code,
            count: alert.count,
            windowSeconds: alert.windowSeconds,
            ...(alert.queue === undefined ? {} : { queue: alert.queue }),
            ...(alert.context === undefined ? {} : { context: alert.context }),
            ...(alert.outcome === undefined ? {} : { outcome: alert.outcome }),
          });
        for (const rule of skipped) logEvent('watchdog.rule_skipped', { reasonCode: rule });
      }),
    ],
  },
];
