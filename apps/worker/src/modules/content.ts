import { READ_ASK_ORDER_AUDIENCE, READ_ORDER_AUDIENCE } from '@knowscroll/backend/modules/content';
import type { Provider, FactoryProvider } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { createBoss, JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  catalogueProviders,
  contentProviders,
  gatedReelProviders,
  libraryPassageProviders,
  madeToOrderProviders,
  reelOrderProviders,
  scrollProductionSenderProviders,
} from '@knowscroll/backend/modules/content/nest-providers';
import {
  PRODUCTION_REASONING_HARNESS,
  ANTHROPIC_PRODUCTION_REASONING_HARNESS,
  WITH_PRODUCTION_SCOPE,
  type ProductionReasoningHarness,
  type WithProductionScope,
} from '@knowscroll/backend/reasoning';
import { scrollProductionConsumers } from '../production-jobs.js';
import { gapLoopConsumers } from '../growth-jobs.js';
import { releasePolicyConsumers } from '../release-policy-jobs.js';
import { topicGrowthConsumers } from '../topic-growth-jobs.js';
import { DATABASE, LOG_EVENT, WORKER_CONFIG, PG_BOSS } from '../tokens.js';

export const libraryPassageWiring: Provider[] = [
  // Residents' finds about library assets and the room's memory, on a heartbeat (v3 R-8, D-248). They read the library's prose.
  ...libraryPassageProviders({ database: DATABASE }),
];

export const reelOrderWiring: Provider[] = [
  // The Reel queue (#966): cutroom-v2's order port, bound only where the worker holds the engine's address and token (it is `null` elsewhere),
  // and the feed over it. The token is read here and in no other process.
  ...reelOrderProviders({ database: DATABASE, workerConfig: WORKER_CONFIG, logEvent: LOG_EVENT }),
];

export const contentWiring: Provider[] = [
  ...contentProviders(),
  ...gatedReelProviders(),
  // The topic catalogue (D-419): data in Postgres, read by every module that names a topic.
  ...catalogueProviders({ database: DATABASE }),
  ...madeToOrderProviders({ database: DATABASE, orderAudiences: [READ_ORDER_AUDIENCE, READ_ASK_ORDER_AUDIENCE] }),
  ...scrollProductionSenderProviders({ boss: PG_BOSS }),
];

export const libraryConsumers: FactoryProvider = {
  provide: Symbol('worker.libraryConsumers'),
  inject: [
    PRODUCTION_REASONING_HARNESS,
    ANTHROPIC_PRODUCTION_REASONING_HARNESS,
    WITH_PRODUCTION_SCOPE,
    LOG_EVENT,
    DATABASE,
    PG_BOSS,
    WORKER_CONFIG,
  ],
  useFactory: (
    productionHarness: ProductionReasoningHarness,
    anthropicHarness: ProductionReasoningHarness | null,
    withProductionScope: WithProductionScope,
    logEvent: LogEvent,
    db: Kysely<Database>,
    boss: ReturnType<typeof createBoss>,
    config: WorkerConfig,
  ): readonly JobConsumer<unknown>[] => [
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
  ],
};
