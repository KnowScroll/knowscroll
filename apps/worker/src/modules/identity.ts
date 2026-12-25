import {
  identityScopeOwnerProviders,
  clearExplorationFor,
  dataExportFor,
  deleteAccountFor,
  identitySweepProviders,
} from '@knowscroll/backend/modules/identity/nest-providers';
import { CHECK_ASSET_AUDIENCE, type CheckAssetAudience } from '@knowscroll/backend/modules/content';
import type { Provider, FactoryProvider } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import {
  eraseCurrentAccount,
  eraseCurrentExploration,
  exportCurrentPerson,
} from '@knowscroll/backend/erasure-registry';
import { clearReasoning } from '@knowscroll/backend/reasoning/nest-providers';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  SWEEP_SIGN_IN_RECORDS,
  sweepSignInRecordsQueue,
  type SweepSignInRecords,
} from '@knowscroll/backend/modules/identity';
import { DATABASE, LOG_EVENT, WORKER_CONFIG, PG_BOSS } from '../tokens.js';
import { accountPrivacyConsumers, clearExplorationConsumers } from '../privacy.js';

export const identityScopeOwnerWiring: Provider[] = [...identityScopeOwnerProviders()];

export const identitySweepWiring: Provider[] = [...identitySweepProviders({ database: DATABASE })];

export const accountConsumers: FactoryProvider = {
  provide: Symbol('worker.accountConsumers'),
  inject: [CHECK_ASSET_AUDIENCE, LOG_EVENT, DATABASE, PG_BOSS, WORKER_CONFIG],
  useFactory: (
    audience: CheckAssetAudience,
    logEvent: LogEvent,
    db: Kysely<Database>,
    boss: ReturnType<typeof createBoss>,
    config: WorkerConfig,
  ): readonly JobConsumer<unknown>[] => [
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
  ],
};

export const signInSweepConsumers: FactoryProvider = {
  provide: Symbol('worker.signInSweepConsumers'),
  inject: [SWEEP_SIGN_IN_RECORDS, LOG_EVENT],
  useFactory: (sweepSignInRecords: SweepSignInRecords, logEvent: LogEvent): readonly JobConsumer<unknown>[] => [
    // Every 15 minutes (pg-boss cron, review m12): expired links and long-ended sessions.
    jobConsumer(sweepSignInRecordsQueue, async () => {
      const removed = await sweepSignInRecords();
      logEvent('identity.sign_in_records_swept', { count: removed.links + removed.sessions + removed.exports });
    }),
  ],
};
