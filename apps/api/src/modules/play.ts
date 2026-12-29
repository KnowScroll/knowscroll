import type { Provider } from '@nestjs/common';
import { PLAY_USE_CASES } from '@knowscroll/backend/modules/play';
import { playProviders } from '@knowscroll/backend/modules/play/nest-providers';
import { WITH_PERSONAL_SCOPE } from '../tokens.js';

/** Play for the API composition root: what a person earned, over content's topics and identity's fence, which the content and experience wiring bind. */
export const playWiring: Provider[] = playProviders({ withPersonalScope: WITH_PERSONAL_SCOPE });

export { PLAY_USE_CASES };
