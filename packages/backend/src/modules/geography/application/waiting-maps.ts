import type { ReadStandings } from '../../access/public.js';
import type { ReadWaitingUniverses, WaitingUniverse } from '../../personal-context/public.js';
import type { GeographyPorts, MayBuildMap } from './ports.js';
import { continueCartography } from './request.js';

/** How many universes one look finds. */
const PAGE = 200;

/** Worker consumer of `geography.build-waiting-maps`. */
export type BuildWaitingMaps = (signal: AbortSignal) => Promise<{ readonly started: number }>;

/**
 * Starts a map run for everybody whose reading waits for one and who has the Universe. While a person is without the Universe,
 * their reading is kept and its topics are marked, but no run starts (feature control, D-522). Once they have it, this run takes the
 * marked topics up and starts the next one until none waits, so the map becomes the one they would have had.
 *
 * Safe to run at any time and twice: a person with a run, or with nothing waiting, is left alone. When the time of the job is over
 * it stops; the next one goes on, because whoever was started no longer waits.
 */
export function makeBuildWaitingMaps(deps: {
  readonly enabled: () => boolean;
  readonly readWaiting: ReadWaitingUniverses;
  readonly readStandings: ReadStandings;
  readonly start: (person: WaitingUniverse) => Promise<boolean>;
}): BuildWaitingMaps {
  return async (signal) => {
    if (!deps.enabled()) return { started: 0 };
    const standingOf = await deps.readStandings();
    let started = 0;
    let after: string | null = null;
    do {
      const waiting = await deps.readWaiting({ after, limit: PAGE });
      for (const person of waiting) {
        if (signal.aborted) return { started };
        if (standingOf(person.accountId).features.universe === 'on' && (await deps.start(person))) started += 1;
      }
      after = waiting.length === PAGE ? (waiting.at(-1)?.universeId ?? null) : null;
    } while (after !== null);
    return { started };
  };
}

/** Starts the run of one person under their root, if reading waits and no run exists. Says whether it did. */
export function makeStartWaitingMap(
  p: Pick<
    GeographyPorts,
    | 'withScope'
    | 'fenceOwn'
    | 'fenceRecording'
    | 'store'
    | 'newId'
    | 'enqueue'
    | 'enqueueRetirement'
    | 'now'
    | 'readDirty'
  > & { readonly mayBuild: MayBuildMap },
): (person: WaitingUniverse) => Promise<boolean> {
  return async ({ universeId, privacyEpoch, recordingGeneration }) => {
    const authority = {
      universeId,
      privacyEpoch,
      actor: { kind: 'system', purpose: 'geography.build-waiting-maps' },
    } as const;
    const entered = await p.withScope(authority, async (scope) => {
      if ((await p.fenceOwn(scope)).kind !== 'active') return false;
      // The list this person came from may be old by now.
      if (!(await p.mayBuild(scope))) return false;
      const gate = await p.fenceRecording(scope, recordingGeneration);
      if (gate.kind !== 'recording') return false;
      const state = await p.store.state(scope);
      if (state.activeRunId) return false;
      const next = await continueCartography(p, gate.scope, { ...state, desiredRevision: state.desiredRevision + 1 });
      return next.activeRunId !== undefined;
    });
    return entered.kind === 'entered' && entered.value;
  };
}
