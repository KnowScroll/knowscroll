import type {
  FenceOwnAccount,
  FencePersonalRecording,
  PersonalScopeTx,
  WithPersonalScope,
} from '../../identity/public.js';
import type { ReadGeographySceneInput } from '../../geography/public.js';
import type { Catalogue } from '../../content/public.js';
import type { EngineLifecycle, EngineRooms, ReadEngineStanding, WriteEngineRoom } from '../../rooms/public.js';
import type { Notices } from '../../notices/public.js';
import type { ReadBlockedAmong, ReadBlockersAmong, ReadFriendAccounts, ReadPublicPeople } from '../../social/public.js';
import type { MatchInputs } from '../domain/inputs.js';
import type { Topic } from '../domain/grouping.js';

/**
 * `profile_required`: matching needs a claimed sharing profile and the person has none. `limit_reached`: a "not now" is changed to a
 * yes, and the rooms the person is in, with the invitations that wait, already fill the places they may hold. They are the two
 * refusals that tell the person why, because they can act on it.
 */
export type MatchmakerRefusal = 'invalid_input' | 'unavailable' | 'profile_required' | 'limit_reached';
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
  /** The person's copy of what matching reads; none while they are off or before the first refresh. */
  readInputs(scope: PersonalScopeTx): Promise<MatchInputs | undefined>;
  /**
   * Invitations that hold one of the person's places among their engine rooms: not lapsed, and either unanswered or answered yes
   * with the room not yet open (`holdsPlace`). They count with the rooms the person is in, so a person cannot be matched past the
   * limit while their invitations wait.
   */
  waitingInvites(scope: PersonalScopeTx, accountId: string, now: Date): Promise<readonly InviteRow[]>;
  /**
   * The topics matching must not use for the person, from its own memory: topics of rooms they left or were removed from, which
   * never lift, and topics they answered "Not now" to, until their cooldown lifts. Lifted ones are not returned.
   */
  readAvoided(scope: PersonalScopeTx, now: Date): Promise<readonly Topic[]>;
  /**
   * Remembers topics for the person, and forgets the cooldowns that have lifted. `liftsAt: null` is for good, and is never turned into a
   * cooldown by a later note; a cooldown is only moved later. With nothing to note it only forgets.
   */
  noteAvoided(
    scope: PersonalScopeTx,
    notes: readonly { readonly topic: Topic; readonly liftsAt: Date | null }[],
    now: Date,
  ): Promise<void>;
}

/** The person that a job names: the universe and its epoch, the account and the recording generation the pass saw. IDs only. */
export interface PersonRef {
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly accountId: string;
  readonly recordingGeneration: number;
}

/** How long invitations last, when a room opens, how many rooms a night writes and how long a rested room is kept (settings, `KS_MATCHMAKER_*`, `KS_ROOMS_RESTING_DELETE_DAYS`). */
export interface LifecycleRules extends MatchRules {
  readonly openAt: number;
  readonly inviteDays: number;
  readonly roomsPerNight: number;
  readonly restingDeleteDays: number;
}

/** One invitation as the matchmaker stores it (migrations 0148 and 0149). */
export interface InviteRow {
  readonly inviteId: string;
  readonly roomId: string;
  readonly accountId: string;
  readonly universeId: string;
  readonly sentAt: Date;
  readonly expiresAt: Date;
  readonly answer: 'yes' | 'no' | undefined;
  readonly answeredAt: Date | undefined;
  /** When the person became a member of the room; none until then. */
  readonly joinedAt: Date | undefined;
  /** The room's own topic; none for an invitation written before migration 0149. */
  readonly topic: Topic | undefined;
}

export type NewInvite = Pick<InviteRow, 'inviteId' | 'roomId' | 'sentAt' | 'expiresAt'> & { readonly topic: Topic };

/** What asking one person into a room came to. `exists`: they had been asked already, so nothing was written twice. */
export type InviteOutcome = 'invited' | 'exists' | 'out';

/** A yes-sayer to enter the scope of, to open a room two people said yes to at once. */
export interface ReadyRoom {
  readonly roomId: string;
  readonly person: Pick<PersonRef, 'universeId' | 'privacyEpoch' | 'accountId'>;
}

/**
 * Matchmaker's invitations. The scope methods run inside the caller's open personal scope; the rest read and delete Matchmaker's own
 * rows by room, with no scope, for the settle that works on rooms and not on a person.
 */
export interface InviteStore {
  /** Stores an invitation for the scope's universe; one for a person and room only. */
  insert(scope: PersonalScopeTx, accountId: string, invite: NewInvite): Promise<'inserted' | 'exists'>;
  /** The caller's invitations that wait: not lapsed, unanswered or answered yes, and not yet joined, oldest first. */
  waiting(scope: PersonalScopeTx, accountId: string, now: Date): Promise<readonly InviteRow[]>;
  /** The caller's invitation by ID; none for another person's or an unknown one. */
  byId(scope: PersonalScopeTx, accountId: string, inviteId: string): Promise<InviteRow | undefined>;
  /** Records the answer and when it was given. */
  setAnswer(scope: PersonalScopeTx, inviteId: string, answer: 'yes' | 'no', now: Date): Promise<void>;
  /** Every invitation of one room, whoever it went to, in the scope's own transaction. */
  ofRoom(scope: PersonalScopeTx, roomId: string): Promise<readonly InviteRow[]>;
  /** Marks these people's invitations to the room as joined. */
  markJoined(scope: PersonalScopeTx, roomId: string, accountIds: readonly string[], now: Date): Promise<void>;
  /** Rooms whose invitations have all lapsed with nobody joined, at most `limit`. */
  lapsedRooms(now: Date, limit: number): Promise<readonly string[]>;
  /** Rooms with enough yeses and a yes-sayer not yet in, each with one yes-sayer whose scope can open it: hidden ones take no place. */
  readyRooms(input: {
    readonly now: Date;
    readonly openAt: number;
    readonly limit: number;
    readonly hidden: ReadonlySet<string>;
  }): Promise<readonly ReadyRoom[]>;
  /** How many invitations of each of these rooms still hold a place (unanswered, or yes and not yet in), not lapsed. */
  waitingByRoom(roomIds: readonly string[], now: Date): Promise<ReadonlyMap<string, number>>;
  /** Who still holds a place in a room by such an invitation, by room. */
  waitingPeople(now: Date): Promise<ReadonlyMap<string, readonly string[]>>;
  /** Such invitations of these people to these rooms last until `until`; one that is locked at that moment is passed over. */
  keepWaiting(
    held: { readonly roomIds: readonly string[]; readonly accountIds: readonly string[] },
    now: Date,
    until: Date,
  ): Promise<void>;
  /** Every account that was ever invited to the room. */
  invitedTo(roomId: string): Promise<ReadonlySet<string>>;
  /** Deletes every invitation of these rooms: the rooms are deleted, and nothing is left of them. */
  deleteForRooms(roomIds: readonly string[]): Promise<number>;
}

/** The nightly pool. It reads Matchmaker's own two tables, no Geography, and holds no personal scope. */
export interface PoolStore {
  /**
   * Opted-in universes that are active, not being cleared and recording, with inputs refreshed since `freshSince` that name at
   * least one planet: at most `limit`, those considered longest ago first (never considered first), then by universe ID. The same
   * people are never always the first `limit`.
   */
  readPool(query: { readonly freshSince: Date; readonly limit: number }): Promise<readonly PoolRow[]>;
  /** Says these universes were considered at `at`, so the next pool takes others first. Moves nothing else. */
  markConsidered(universeIds: readonly string[], at: Date): Promise<void>;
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
  /** Whether the person has Rooms (feature control), which matching puts them into. */
  readonly hasRooms: (scope: PersonalScopeTx) => Promise<boolean>;
  readonly store: MatchmakerStore;
  now(): Date;
}

/** What a refresh of one universe's inputs needs. */
export interface RefreshPorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  /** Rooms' standing of the person: the refresh keeps the topics they left, so matching remembers them when the room is gone. */
  readonly readEngineStanding: ReadEngineStanding;
  /** Geography's public read of the person's own map. Never a table of Geography's. */
  readonly readGeography: ReadGeographySceneInput;
  readonly store: MatchmakerStore;
  now(): Date;
}

export interface SweepPorts {
  readonly now: () => Date;
  readonly store: SweepInputsStore;
}

export type ReadHasRooms = () => Promise<(accountId: string) => boolean>;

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
  /** Who has Rooms (feature control, D-522), as it is now. Nobody else is matched or invited. */
  readonly readHasRooms: ReadHasRooms;
  readonly store: MatchmakerStore;
  readonly pool: PoolStore;
  readonly catalogue: Catalogue;
  readonly rules: () => MatchRules;
  /** The most people one pass reads (`POOL_LIMIT` unless a test says less). */
  readonly poolLimit?: number;
  now(): Date;
}

/** What one visit to a person's own scope needs: the same reads the nightly match makes. */
export type VisitPorts = Pick<
  MatchPorts,
  | 'withScope'
  | 'fenceOwn'
  | 'fenceRecording'
  | 'readPeople'
  | 'readFriends'
  | 'readBlocked'
  | 'readBlockers'
  | 'readEngineStanding'
  | 'readHasRooms'
  | 'store'
>;

/** What writing an invitation needs, inside one person's own scope. */
export interface InvitePorts extends Pick<
  VisitPorts,
  'withScope' | 'fenceOwn' | 'fenceRecording' | 'readPeople' | 'readEngineStanding' | 'store'
> {
  readonly invites: InviteStore;
  readonly notices: Notices;
  readonly rules: () => LifecycleRules;
  /** A stable ID from a name: the same invitation is the same ID. */
  idFor(name: string): string;
  now(): Date;
}

/** What writing one room needs. */
export interface WriteRoomPorts extends VisitPorts {
  readonly catalogue: Catalogue;
  readonly invites: InviteStore;
  readonly notices: Notices;
  readonly lifecycle: EngineLifecycle;
  readonly writeRoom: WriteEngineRoom;
  readonly rules: () => LifecycleRules;
  idFor(name: string): string;
  now(): Date;
}

/** What the invitation use cases (the API) need. */
export interface AnswerPorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readPeople: ReadPublicPeople;
  /** Which of some accounts the person blocked: leaves them off the card and decides who may sit with them. */
  readonly readBlocked: ReadBlockedAmong;
  /** Server-only: which of some accounts blocked the person. It only ever leaves someone out and is never shown. */
  readonly readBlockers: ReadBlockersAmong;
  readonly readEngineStanding: ReadEngineStanding;
  readonly store: MatchmakerStore;
  readonly invites: InviteStore;
  readonly rooms: EngineRooms;
  readonly catalogue: Catalogue;
  readonly openAt: () => number;
  /** `KS_MATCHMAKER_MAX_ENGINE_ROOMS`: the most engine rooms, and waiting invitations, one person holds at once. */
  readonly maxEngineRooms: () => number;
  /** `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`: how long a "Not now" keeps the topic from the person. */
  readonly declineCooldownDays: () => number;
  /** Queues a settle soon after a yes, in the same transaction, so two yeses given at the same moment still open the room. */
  settleSoon(scope: PersonalScopeTx, roomId: string, now: Date): Promise<void>;
  now(): Date;
}

/** What the settle needs. */
export interface SettlePorts extends VisitPorts {
  readonly pool: PoolStore;
  readonly invites: InviteStore;
  readonly rooms: EngineRooms;
  readonly lifecycle: EngineLifecycle;
  readonly inviter: (
    person: PersonRef,
    room: { readonly roomId: string; readonly topic: Topic },
  ) => Promise<InviteOutcome>;
  readonly rules: () => LifecycleRules;
  now(): Date;
}
