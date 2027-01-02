import { socialPeopleProviders, visitRefreshProviders } from '@knowscroll/backend/modules/social/nest-providers';
import type { Provider } from '@nestjs/common';
import { WITH_PERSONAL_SCOPE } from '../tokens.js';

export const socialReadWiring: Provider[] = [
  ...visitRefreshProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  // An AI inhabitant answers a member's ask through the recording-aware personal harness (D-270); it reads people and content only.
  ...socialPeopleProviders(),
];
