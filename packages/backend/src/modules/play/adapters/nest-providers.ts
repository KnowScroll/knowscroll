import { READ_ENCOUNTER_TOPICS, type ReadEncounterTopics } from '../../content/public.js';
import { FENCE_OWN_ACCOUNT, type FenceOwnAccount, type WithPersonalScope } from '../../identity/public.js';
import { makeReadLandmarks } from '../application/read-landmarks.js';
import { makeReadOrbit } from '../application/read-orbit.js';
import { PLAY_USE_CASES, type PlayUseCases } from '../public.js';
import { playStore } from './play-store.js';

/** What the play use cases need from the rest of the system, chosen by the composition root. */
export interface PlayDeps {
  readonly withPersonalScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readTopics: ReadEncounterTopics;
}

export function playUseCases(deps: PlayDeps): PlayUseCases {
  const ports = { ...deps, store: playStore };
  return { readLandmarks: makeReadLandmarks(ports), readOrbit: makeReadOrbit(ports) };
}

/** The API's play use cases. Needs content's topics and identity's fence in the same composition root. */
export function playProviders(tokens: { readonly withPersonalScope: symbol }) {
  return [
    {
      provide: PLAY_USE_CASES,
      inject: [tokens.withPersonalScope, FENCE_OWN_ACCOUNT, READ_ENCOUNTER_TOPICS],
      useFactory: (
        withPersonalScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readTopics: ReadEncounterTopics,
      ): PlayUseCases => playUseCases({ withPersonalScope, fenceOwn, readTopics }),
    },
  ];
}
