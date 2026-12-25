import {
  orderAudienceProviders,
  scenarioWorkerProviders,
  scenariosRecordingOwnerProviders,
} from '@knowscroll/backend/modules/scenarios/nest-providers';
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
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { RECORDING_REASONING_HARNESS } from '@knowscroll/backend/reasoning';
import { DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG } from '../tokens.js';

export const orderAudienceWiring: Provider[] = [
  // Who may reach a branch's Scroll, so the data export keeps a title only for those still in its thread.
  ...orderAudienceProviders({ database: DATABASE }),
];

export const scenarioWiring: Provider[] = [
  // The planner step and the short-answer writer run on the recording-aware harness (D-270).
  ...scenarioWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    harness: RECORDING_REASONING_HARNESS,
    config: WORKER_CONFIG,
  }),
  ...scenariosRecordingOwnerProviders(),
];

export const scenarioConsumers: FactoryProvider = {
  provide: Symbol('worker.scenarioConsumers'),
  inject: [SUGGEST_SCENARIO_DRAFT, WRITE_SCENARIO_ANSWER, RESOLVE_SCENARIO_BRANCHES, LOG_EVENT],
  useFactory: (
    suggestDraft: SuggestStep,
    writeAnswer: WriteAnswerStep,
    resolveBranches: () => Promise<ResolveSummary>,
    logEvent: LogEvent,
  ): readonly JobConsumer<unknown>[] => [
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
  ],
};
