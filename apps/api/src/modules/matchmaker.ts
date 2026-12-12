import type { Provider } from '@nestjs/common';
import { matchmakerApiProviders } from '@knowscroll/backend/modules/matchmaker/nest-providers';
import { engineStandingProviders } from '@knowscroll/backend/modules/rooms/nest-providers';
import { API_CONFIG, DATABASE, ENQUEUE_JOB, WITH_PERSONAL_SCOPE } from '../tokens.js';

/**
 * Matching for the API composition root: the use cases behind `/v1/matchmaker/*`, the person's own opt-in and their invitations. They
 * read a claimed profile through Social's people read, which the social wiring already binds, and let people into a room through
 * Rooms' engine rooms, which the rooms wiring binds. A changed answer is checked against the person's own places and a yes against
 * the blocks they are part of, so it binds Rooms' standing read and uses Social's block reads, which the social wiring binds.
 * The nightly pass and the refresh of inputs run in the worker.
 */
export const matchmakerWiring: Provider[] = [
  ...engineStandingProviders(),
  ...matchmakerApiProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    enqueueJob: ENQUEUE_JOB,
    apiConfig: API_CONFIG,
  }),
];
