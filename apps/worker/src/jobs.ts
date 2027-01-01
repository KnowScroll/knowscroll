import type { Provider, FactoryProvider } from '@nestjs/common';
import type { JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import { accessReadProviders } from '@knowscroll/backend/modules/access/nest-providers';
import { DATABASE, JOB_CONSUMERS } from './tokens.js';
import { sceneWiring, formationConsumers, sceneConsumers } from './modules/scenes.js';
import { geographyWiring, cartographyWiring, geographyConsumers } from './modules/geography.js';
import { socialReadWiring, threadGuestWiring } from './modules/social.js';
import {
  roomsRecordingOwnerWiring,
  residentWiring,
  roomFeedAndPurgeWiring,
  roomReelFeedWiring,
  engineRoomWiring,
  roomConsumers,
} from './modules/rooms.js';
import { noticeWiring } from './modules/notices.js';
import { libraryPassageWiring, reelOrderWiring, contentWiring, libraryConsumers } from './modules/content.js';
import { matchingWiring, matchmakerLifecycleWiring, matchmakerConsumers } from './modules/matchmaker.js';
import { materialChangeWiring, evidenceWiring, evidenceConsumers } from './modules/evidence.js';
import {
  identityScopeOwnerWiring,
  identitySweepWiring,
  accountConsumers,
  signInSweepConsumers,
} from './modules/identity.js';
import { supplyWiring, askOrderWiring, supplyConsumers } from './modules/supply.js';
import { plannerWiring, plannerConsumers } from './modules/planner.js';
import { experienceReadWiring, coverOutcomeWiring, experienceConsumers } from './modules/experience.js';
import { composerWiring, composerOwnerWiring, composerConsumers } from './modules/composer.js';
import { orderAudienceWiring, scenarioWiring, scenarioConsumers } from './modules/scenarios.js';
import { personalContextWiring } from './modules/personal-context.js';
import { feedbackWiring, feedbackConsumers } from './modules/feedback.js';
import { watchdogWiring, watchdogConsumers } from './modules/operator.js';
import { reasoningWiring, reasoningConsumers } from './modules/reasoning.js';

/** The consumers, in the order the worker registers them. */
const CONSUMER_GROUPS: FactoryProvider[] = [
  formationConsumers,
  libraryConsumers,
  accountConsumers,
  sceneConsumers,
  geographyConsumers,
  supplyConsumers,
  scenarioConsumers,
  plannerConsumers,
  composerConsumers,
  experienceConsumers,
  roomConsumers,
  matchmakerConsumers,
  evidenceConsumers,
  signInSweepConsumers,
  reasoningConsumers,
  feedbackConsumers,
  watchdogConsumers,
];

/**
 * The worker's explicit consumer registry: every queue this process claims work from and the use
 * case that handles it. Nothing is discovered by decorators or scanning.
 */
export const jobWiring: Provider[] = [
  ...accessReadProviders({ database: DATABASE }),
  ...sceneWiring,
  ...geographyWiring,
  ...socialReadWiring,
  ...roomsRecordingOwnerWiring,
  ...noticeWiring,
  ...residentWiring,
  ...libraryPassageWiring,
  ...roomFeedAndPurgeWiring,
  ...reelOrderWiring,
  ...roomReelFeedWiring,
  ...matchingWiring,
  ...engineRoomWiring,
  ...matchmakerLifecycleWiring,
  ...cartographyWiring,
  ...materialChangeWiring,
  ...identityScopeOwnerWiring,
  ...supplyWiring,
  ...plannerWiring,
  ...experienceReadWiring,
  ...composerWiring,
  ...coverOutcomeWiring,
  ...composerOwnerWiring,
  ...contentWiring,
  ...threadGuestWiring,
  ...orderAudienceWiring,
  ...askOrderWiring,
  ...scenarioWiring,
  ...personalContextWiring,
  ...evidenceWiring,
  ...identitySweepWiring,
  ...feedbackWiring,
  ...watchdogWiring,
  ...reasoningWiring,
  ...CONSUMER_GROUPS,
  {
    provide: JOB_CONSUMERS,
    inject: CONSUMER_GROUPS.map((group) => group.provide),
    useFactory: (...groups: (readonly JobConsumer<unknown>[])[]): readonly JobConsumer<unknown>[] => groups.flat(),
  },
];
