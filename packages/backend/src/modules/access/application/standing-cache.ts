import type { ReadOn } from '../../identity/public.js';
import type { AccessState } from '../domain/state.js';
import { standings, type ReadStanding, type Standing } from './sights.js';

/** How long one read of the tables may answer. */
export const FRESH_FOR_MS = 5_000;
/**
 * Before that, outside a transaction, the picture is renewed: whatever the request then reads inside its transaction finds a picture
 * that is good for another second, so a personal lock never waits for this question.
 */
export const RENEW_AFTER_MS = 4_000;

interface Picture {
  readonly revision: number;
  readonly standingOf: (accountId: string) => Standing;
  readonly checkedAt: number;
}

export interface StandingCache {
  readonly read: ReadStanding;
  /** Something was saved: the next answer comes from the tables. */
  forget(): void;
}

/**
 * The answers of feature control for one API process: one picture of all settings and members, so that a request asks the database
 * nothing. After `RENEW_AFTER_MS` the next request asks only whether something was saved since, and requests that arrive together share
 * that question. A save arrives at once through `forget`. A failed read is an error for whoever asked; an old picture never answers.
 *
 * Inside an open transaction there is no waiting for the shared question, which needs a second connection: without a fresh picture
 * the answer for this one account is read in that transaction.
 */
export function makeStandingCache(deps: {
  readonly readState: () => Promise<AccessState>;
  readonly readRevision: () => Promise<number>;
  readonly readOne: ReadStanding;
  readonly now: () => number;
}): StandingCache {
  let picture: Picture | undefined;
  let loading: Promise<Picture> | undefined;
  let saves = 0;

  const youngerThan = (ms: number): Picture | undefined =>
    picture !== undefined && deps.now() - picture.checkedAt < ms ? picture : undefined;

  const load = async (): Promise<Picture> => {
    const [checkedAt, startedAfter, old] = [deps.now(), saves, picture];
    let loaded: Picture;
    if (old !== undefined && (await deps.readRevision()) === old.revision) loaded = { ...old, checkedAt };
    else {
      const state = await deps.readState();
      loaded = { revision: state.revision, standingOf: standings(state), checkedAt };
    }
    // A save since the read began may not be in it, so the picture answers those who waited for it and nobody after them.
    if (saves === startedAfter) picture = loaded;
    return loaded;
  };

  const shared = (): Promise<Picture> => {
    if (loading !== undefined) return loading;
    const started = load().finally(() => {
      if (loading === started) loading = undefined;
    });
    loading = started;
    return started;
  };

  return {
    async read(accountId: string, on: ReadOn) {
      const inTransaction = 'scope' in on;
      const known = youngerThan(inTransaction ? FRESH_FOR_MS : RENEW_AFTER_MS);
      if (known !== undefined) return known.standingOf(accountId);
      return inTransaction ? deps.readOne(accountId, on) : (await shared()).standingOf(accountId);
    },
    forget() {
      saves += 1;
      picture = undefined;
      loading = undefined;
    },
  };
}
