import type { ReadEncounterTopics } from '../../content/public.js';
import type { FenceOwnAccount, PersonalScopeTx, WithPersonalScope } from '../../identity/public.js';

/** A landmark in the person's list: the key and name its Scroll gave, its finish, and where and when it was earned. */
export interface LandmarkListing {
  readonly assetId: string;
  readonly revision: number;
  readonly key: string;
  readonly name: string;
  /** Gold for a right answer, plain for any other. */
  readonly tier: 'gold' | 'plain';
  readonly earnedAt: Date;
}

/** Day names in the person's time zone, from the database's clock. */
export interface PlayDays {
  readonly today: string;
  readonly playedDays: readonly string[];
}

/** What people earned, read and never added to. */
export interface PlayStore {
  /** The person's own landmarks, newest first. */
  listLandmarks(scope: PersonalScopeTx): Promise<readonly LandmarkListing[]>;
  /**
   * Today, and the recent days on which the person answered a question, as `YYYY-MM-DD` in `timeZone` (UTC when the
   * database does not know the name). Looks back far enough to cover the week that contains today.
   */
  readPlayDays(scope: PersonalScopeTx, timeZone: string | undefined): Promise<PlayDays>;
}

export interface PlayPorts {
  readonly withPersonalScope: WithPersonalScope;
  /** Own root, then own account: precedes every row, so a read cannot race the account's deletion. */
  readonly fenceOwn: FenceOwnAccount;
  /** The catalogue topics of a Scroll revision, to say which planet a landmark belongs on. */
  readonly readTopics: ReadEncounterTopics;
  readonly store: PlayStore;
}
