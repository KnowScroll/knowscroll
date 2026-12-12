import type {
  FenceOwnAccount,
  FencePersonalRecording,
  PersonalScopeTx,
  WithPersonalScope,
} from '../../identity/public.js';
import type { ReadGeographySceneInput } from '../../geography/public.js';
import type { Catalogue } from '../../content/public.js';
import type { ReadEngineStanding } from '../../rooms/public.js';
import type { ReadBlockedAmong, ReadBlockersAmong, ReadFriendAccounts, ReadPublicPeople } from '../../social/public.js';
import type { MatchInputs } from '../domain/inputs.js';

/**
 * `profile_required`: matching needs a claimed sharing profile and the person has none. It is the one refusal that tells the person
 * why, because they can act on it.
 */
export type MatchmakerRefusal = 'invalid_input' | 'unavailable' | 'profile_required';
export type Result<T> =
  { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'refused'; readonly code: MatchmakerRefusal };
export const refuse = (code: MatchmakerRefusal): Result<never> => ({ kind: 'refused', code });
export const ok = <T>(value: T): Result<T> => ({ kind: 'ok', value });

/** What a universe has said about matching. */
export interface OptInRow {
  readonly enabled: boolean;
  /** "Tell me when I'm matched into a new room." */
  readonly notifyMatch: boolean;
  readonly changedAt: Date;
  /** When the person's inputs are next refreshed; none while they are off. */
  readonly nextCheckAt: Date | null;
}

/** An opted-in universe with its inputs, as the nightly pool reads it. */
export interface PoolRow {
  readonly universeId: string;
  readonly accountId: string;
  readonly privacyEpoch: number;
  /** The recording generation the pool saw: the person's own scope rechecks it. */
  readonly recordingGeneration: number;
  readonly planetKeys: readonly string[];
  readonly systemKeys: readonly string[];
}

/** Matchmaker's own rows of one universe. Every method runs inside the caller's open personal scope and reads only these tables. */
export interface MatchmakerStore {
  readOptIn(scope: PersonalScopeTx): Promise<OptInRow | undefined>;
  /** Stores the whole opt-in of the scope's universe, replacing what was there. */
  saveOptIn(scope: PersonalScopeTx, accountId: string, row: OptInRow): Promise<void>;
  /** Replaces the universe's inputs. */
  writeInputs(scope: PersonalScopeTx, inputs: MatchInputs, now: Date): Promise<void>;
  /** Forgets the universe's inputs. */
  deleteInputs(scope: PersonalScopeTx): Promise<void>;
  /** Moves the next refresh of an opted-in universe; changes nothing else. */
  scheduleCheck(scope: PersonalScopeTx, at: Date): Promise<void>;
  /** Invitations the person has not answered and that have not lapsed. */
  waitingInvites(scope: PersonalScopeTx, accountId: string, now: Date): Promise<number>;
}

/** The nightly pool. It reads Matchmaker's own two tables, no Geography, and holds no personal scope. */
export interface PoolStore {
  /**
   * Opted-in universes that are active, not being cleared and recording, with inputs refreshed since `freshSince` that name at
   * least one planet: at most `limit`, in a fixed order.
   */
  readPool(query: { readonly freshSince: Date; readonly limit: number }): Promise<readonly PoolRow[]>;
}

/** Discovery of universes whose inputs are due; the adapter hands each over in the same transaction as the lease. */
export interface SweepInputsStore {
  /**
   * Looks at the first `limit` opted-in universes whose `next_check_at` has passed, oldest first, in one transaction. The ones
   * that can be refreshed now (active, not being cleared, recording on) go to `refresh` jobs and their next look moves to
   * `leaseUntil`; any other moves to `parkUntil`, so a refused universe never stays at the head of the index. Skips rows another
   * transaction holds.
   */
  handOverDue(input: {
    readonly now: Date;
    readonly limit: number;
    readonly leaseUntil: Date;
    readonly parkUntil: Date;
  }): Promise<{ readonly looked: number; readonly handedOver: number }>;
}

/** The sizes a pass uses; settings with these defaults, not constants of the code (`KS_MATCHMAKER_*`). */
export interface MatchRules {
  readonly minGroup: number;
  readonly maxGroup: number;
  readonly maxEngineRooms: number;
}

/** What the opt-in use cases need. */
export interface OptInPorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readPeople: ReadPublicPeople;
  readonly store: MatchmakerStore;
  now(): Date;
}

/** What a refresh of one universe's inputs needs. */
export interface RefreshPorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  /** Geography's public read of the person's own map. Never a table of Geography's. */
  readonly readGeography: ReadGeographySceneInput;
  readonly store: MatchmakerStore;
  now(): Date;
}

export interface SweepPorts {
  readonly now: () => Date;
  readonly store: SweepInputsStore;
}

/** What the nightly match needs. */
export interface MatchPorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  readonly readPeople: ReadPublicPeople;
  readonly readFriends: ReadFriendAccounts;
  readonly readBlocked: ReadBlockedAmong;
  /** Server-only: used to leave a pair out of a group, never to say that anyone was blocked. */
  readonly readBlockers: ReadBlockersAmong;
  readonly readEngineStanding: ReadEngineStanding;
  readonly store: MatchmakerStore;
  readonly pool: PoolStore;
  readonly catalogue: Catalogue;
  readonly rules: () => MatchRules;
  now(): Date;
}
