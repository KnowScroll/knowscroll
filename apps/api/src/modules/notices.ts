import type { Provider } from '@nestjs/common';
import { noticesProviders } from '@knowscroll/backend/modules/notices/nest-providers';
import { WITH_PERSONAL_SCOPE } from '../tokens.js';

/**
 * Notices for the API composition root: the recorder Rooms calls inside a send, and the use cases behind `/v1/notices/*`. They read
 * people and blocks and bump inbox revisions through Social's ports, which the social wiring already binds.
 */
export const noticesWiring: Provider[] = noticesProviders({ withPersonalScope: WITH_PERSONAL_SCOPE });
