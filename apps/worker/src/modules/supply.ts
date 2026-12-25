import {
  askOrderAudienceProviders,
  quickAnswerProviders,
  quickAnswerPurgeProviders,
  supplyProviders,
  supplyRecordingOwnerProviders,
} from '@knowscroll/backend/modules/supply/nest-providers';
import {
  answerQuickAnswerQueue,
  purgeQuickAnswersQueue,
  resolveSupplyQueue,
  ANSWER_QUICK_ANSWER,
  PURGE_QUICK_ANSWERS,
  RESOLVE_CONTENT_REQUEST,
  type AnswerQuickAnswerUseCase,
  type PurgeQuickAnswers,
  type ResolveRequest,
} from '@knowscroll/backend/modules/supply';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import { RECORDING_REASONING_HARNESS } from '@knowscroll/backend/reasoning';
import { ENQUEUE_JOB, DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG } from '../tokens.js';

export const supplyWiring: Provider[] = [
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
];

export const askOrderWiring: Provider[] = [...askOrderAudienceProviders({ database: DATABASE })];

export const supplyConsumers: FactoryProvider = {
  provide: Symbol('worker.supplyConsumers'),
  inject: [RESOLVE_CONTENT_REQUEST, ANSWER_QUICK_ANSWER, PURGE_QUICK_ANSWERS],
  useFactory: (
    resolveRequest: ResolveRequest,
    answerQuickAnswer: AnswerQuickAnswerUseCase,
    purgeQuickAnswers: PurgeQuickAnswers,
  ): readonly JobConsumer<unknown>[] => [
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
  ],
};
