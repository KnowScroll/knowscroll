/**
 * What a room is allowed to be. A room's kind is its rule set: who may join, who may invite, whether AI residents live
 * there, who looks after it, how big it grows and when it rests. Every rule that used to be stored on the room row reads
 * from here, so a kind can never drift from its rules. No database, clock or crypto.
 */

/** `engine` rooms are made by the matchmaker; `private` rooms by a person; `library` rooms are the six public subject rooms (transitional: they go in PR 9). */
export type RoomKind = 'engine' | 'private' | 'library';

/** `engine`: only the engine adds people. `invite`: a member's invitation or an invite link. `open`: anyone with a sharing profile. */
export type KindJoin = 'engine' | 'invite' | 'open';
/** `none`: no one invites. `members`: any member (the maker may turn it off). */
export type KindInvite = 'none' | 'members';
/** Who looks after the room: the operator, the person who made it, or a moderator the operator names. */
export type KindCare = 'operator' | 'maker' | 'moderator';

export interface KindRules {
  readonly join: KindJoin;
  readonly invite: KindInvite;
  /** Whether AI residents live in the room. When false, no resident may speak, be asked, be named or be offered. */
  readonly residents: boolean;
  readonly care: KindCare;
  /** The most current members; none for a room that has no limit. A private room's number is a setting (`KS_ROOMS_PRIVATE_MAX_MEMBERS`). */
  readonly maxMembers: number | null;
  /** Quiet days after which the room rests; none for a room that never does. */
  readonly restAfterDays: number | null;
  /**
   * Whether a member's message wakes a resting room (the design draws a resting room "read-only", the board says members "can still read
   * it and wake it"; the owner decides, so it is one rule here that can flip). Only a kind that rests has a use for it.
   */
  readonly wakeOnMessage: boolean;
  /** The most engine rooms one person is in at once. */
  readonly perPerson?: number;
  /** The most private rooms one person may make. A setting (`KS_ROOMS_PRIVATE_PER_MAKER`). */
  readonly perMaker?: number;
}

/** What a private room allows when a world sets nothing: the defaults of `KS_ROOMS_PRIVATE_MAX_MEMBERS` and `KS_ROOMS_PRIVATE_PER_MAKER`. */
export const PRIVATE_ROOM_DEFAULTS = { maxMembers: 20, perMaker: 5 } as const;

/**
 * The three rule sets. The numbers are the defaults of settings, not constants of the code: a world that sets
 * `KS_ROOMS_PRIVATE_MAX_MEMBERS` or `KS_ROOMS_PRIVATE_PER_MAKER` overrides them for private rooms, and the rest of the code
 * reads the setting where it counts.
 */
export const RULES: Readonly<Record<RoomKind, KindRules>> = {
  engine: {
    join: 'engine',
    invite: 'none',
    residents: true,
    care: 'operator',
    maxMembers: 8,
    restAfterDays: 21,
    wakeOnMessage: true,
    perPerson: 3,
  },
  private: {
    join: 'invite',
    invite: 'members',
    residents: false,
    care: 'maker',
    maxMembers: PRIVATE_ROOM_DEFAULTS.maxMembers,
    restAfterDays: null,
    wakeOnMessage: false,
    perMaker: PRIVATE_ROOM_DEFAULTS.perMaker,
  },
  library: {
    join: 'open',
    invite: 'none',
    residents: true,
    care: 'moderator',
    maxMembers: null,
    restAfterDays: null,
    wakeOnMessage: false,
  },
};

const KINDS: readonly RoomKind[] = ['engine', 'private', 'library'];

/** The kinds whose rooms have residents: what a query lists when it looks for rooms a resident may work in. */
export const kindsWithResidents = (): readonly RoomKind[] => KINDS.filter((kind) => RULES[kind].residents);

/** Whether a stored word is one of the kinds. */
export const isRoomKind = (value: unknown): value is RoomKind => KINDS.some((kind) => kind === value);
