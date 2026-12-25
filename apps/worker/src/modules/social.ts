import {
  socialPeopleProviders,
  visitRefreshProviders,
  threadGuestProviders,
} from '@knowscroll/backend/modules/social/nest-providers';
import type { Provider } from '@nestjs/common';
import { DATABASE, WITH_PERSONAL_SCOPE } from '../tokens.js';

export const socialReadWiring: Provider[] = [
  ...visitRefreshProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  // An AI inhabitant answers a member's ask through the recording-aware personal harness (D-270); it reads people and content only.
  ...socialPeopleProviders(),
];

export const threadGuestWiring: Provider[] = [
  // Scenarios (D-049): the planner answers a draft, and a sweep binds branches to their Scrolls.
  ...threadGuestProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, database: DATABASE }),
];
