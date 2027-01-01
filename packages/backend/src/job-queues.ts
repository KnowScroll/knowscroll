import { backfillLooksQueue, expireFormationQueue, recoverFormationQueue } from './modules/scenes/events.js';
import { projectSceneQueue } from './modules/scenes/public.js';
import {
  backfillGroupsQueue,
  cartographyQueue,
  publishDeltaQueue,
  settleQuietQueue,
  buildWaitingMapsQueue,
  sweepQuietQueue,
} from './modules/geography/public.js';
import {
  answerQuickAnswerQueue,
  briefGapQueueFor,
  purgeQuickAnswersQueue,
  resolveSupplyQueue,
  scanGapsQueue,
} from './modules/supply/public.js';
import {
  checkLibrarySupportQueue,
  produceAnswerQueue,
  produceScrollQueue,
  sweepLibrarySupportQueue,
  sweepReleasePolicyQueue,
  growTopicsQueue,
} from './modules/content/public.js';
import { plannerQueue } from './modules/planner/public.js';
import {
  forceRoomQueue,
  matchQueue,
  refreshInputsQueue,
  settleQueue,
  sweepInputsQueue,
  writeRoomQueue,
} from './modules/matchmaker/public.js';
import { purgeReportsQueue } from './modules/feedback/public.js';
import { watchdogQueue } from './modules/operator/public.js';
import {
  castDueQueue,
  castPassQueue,
  contributeQueue,
  feedHeartbeatQueue,
  purgeRoomQueue,
  reelFeedQueue,
  sceneDueQueue,
  scenePassQueue,
  summariseQueue,
  sweepDeletedRoomsQueue,
} from './modules/rooms/public.js';
import { prepareBufferQueue, pruneDecisionsQueue } from './modules/composer/public.js';
import { pruneCoverOutcomesQueue } from './modules/experience/public.js';
import { resolveBranchesQueue, suggestDraftQueue, writeAnswerQueue } from './modules/scenarios/public.js';
import { queueRegistry } from './infrastructure/jobs/queues.js';
import {
  applyActionEvidenceQueue,
  projectScrollReadingQueue,
  projectEncounterActivityQueue,
} from './modules/evidence/public.js';
import {
  buildDataExportQueue,
  clearExplorationQueue,
  deleteAccountQueue,
  recoverAccountDeletionsQueue,
  recoverClearOperationsQueue,
  sweepSignInRecordsQueue,
} from './modules/identity/public.js';
import { purgeExpiredRequestsQueue, sweepDispatchedAttemptsQueue } from './reasoning/events.js';

/**
 * Every durable queue this release declares. `migrate.js` creates them and applies their
 * policies; the API sends to them; the worker consumes them through its explicit registry; the
 * erasure inventory checks that every queue carrying `universeId` has an eraser. Only one policy
 * depends on a world's settings: the claim of `supply.brief-gap`, which is longer where the gap
 * loop searches the web for new research pages (#895, `pageSearch`).
 */
export const releaseQueuesFor = (options: { readonly pageSearch: boolean }) =>
  queueRegistry([
    clearExplorationQueue,
    recoverClearOperationsQueue,
    deleteAccountQueue,
    recoverAccountDeletionsQueue,
    buildDataExportQueue,
    projectSceneQueue,
    backfillLooksQueue,
    expireFormationQueue,
    recoverFormationQueue,
    cartographyQueue,
    publishDeltaQueue,
    sweepQuietQueue,
    buildWaitingMapsQueue,
    settleQuietQueue,
    backfillGroupsQueue,
    resolveSupplyQueue,
    answerQuickAnswerQueue,
    purgeQuickAnswersQueue,
    scanGapsQueue,
    briefGapQueueFor(options.pageSearch),
    produceScrollQueue,
    produceAnswerQueue,
    checkLibrarySupportQueue,
    sweepLibrarySupportQueue,
    sweepReleasePolicyQueue,
    growTopicsQueue,
    suggestDraftQueue,
    writeAnswerQueue,
    resolveBranchesQueue,
    plannerQueue,
    prepareBufferQueue,
    pruneDecisionsQueue,
    pruneCoverOutcomesQueue,
    contributeQueue,
    castDueQueue,
    castPassQueue,
    sceneDueQueue,
    scenePassQueue,
    summariseQueue,
    feedHeartbeatQueue,
    purgeRoomQueue,
    sweepDeletedRoomsQueue,
    reelFeedQueue,
    sweepInputsQueue,
    refreshInputsQueue,
    matchQueue,
    writeRoomQueue,
    forceRoomQueue,
    settleQueue,
    applyActionEvidenceQueue,
    projectScrollReadingQueue,
    projectEncounterActivityQueue,
    sweepSignInRecordsQueue,
    purgeExpiredRequestsQueue,
    sweepDispatchedAttemptsQueue,
    purgeReportsQueue,
    watchdogQueue,
  ]);

/** The queues of a world that does not search the web: every queue, with the claim times they have always had. */
export const releaseQueues = releaseQueuesFor({ pageSearch: false });
