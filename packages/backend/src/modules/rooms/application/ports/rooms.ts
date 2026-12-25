import type { PersonalScopeTx, SharedScopeTx } from '../../../identity/public.js';
import type { LinkRow, NewLink } from '../link-ports.js';
import { memberOf, residentOfRole, type CastMember } from '../../domain/residents/cast.js';
import type { ResidentId, ResidentRole } from '../../domain/residents/roles.js';
import { RULES, type RoomKind } from '../../domain/kinds.js';
import type { AiLevel, EarlierPlace, NotifySetting, RoomStatus } from '../../domain/membership.js';
import type { RoomRefusal } from './results.js';

// --- Rooms and members --------------------------------------------------------------------

/** The library topic a room is about. */
export interface RoomTopic {
  readonly kind: 'system' | 'planet';
  readonly id: string;
}

export interface RoomRow {
  readonly roomId: string;
  readonly name: string;
  readonly description: string;
  readonly guidelines: string | null;
  /** What the room is; `RULES[kind]` decides its rules. */
  readonly kind: RoomKind;
  /** The library topic of a library or engine room; none for a private room. */
  readonly topic: RoomTopic | null;
  /** The person who looks after a private room; none for any other kind. */
  readonly makerAccountId: string | null;
  /** Whether any member may invite a friend; the maker always may. Read only for a private room. */
  readonly invitesOpen: boolean;
  readonly status: RoomStatus;
  /** The residents that live here, in the order they are shown (D-163). Always empty when `RULES[kind].residents` is false. */
  readonly cast: readonly CastMember[];
  /** The approved kit as stored; none until one is (D-170). Checked when shown. */
  readonly face: { readonly kit: unknown };
}

/**
 * The resident of the room with this ID. A kind without residents has none, whatever its cast rows say: this is the one question
 * every place a resident might speak, be asked or be named puts to the room.
 */
export const residentOf = (room: RoomRow, residentId: ResidentId): CastMember | undefined =>
  RULES[room.kind].residents ? memberOf(room.cast, residentId) : undefined;

/** Whether the room has a resident with this ID (`residentOf`). */
export const hasResident = (room: RoomRow, residentId: ResidentId): boolean =>
  residentOf(room, residentId) !== undefined;

/** The room's resident of a role, if it has one: the one that speaks when a trigger or a kind of ask is for that role. */
export const residentOfRoleIn = (room: RoomRow, role: ResidentRole): CastMember | undefined =>
  RULES[room.kind].residents ? residentOfRole(room.cast, role) : undefined;

/**
 * The library topic of a room where residents work. Only such a room has residents, and its kind always has a topic, so a
 * private room reaching this is a bug, not a case: it fails loudly instead of reading a topic that is not there.
 */
export function residentTopicOf(room: RoomRow): RoomTopic {
  if (room.topic === null || !RULES[room.kind].residents) throw new Error('ROOMS_NO_RESIDENT_TOPIC');
  return room.topic;
}

export interface MemberRow {
  readonly accountId: string;
  readonly endedBy: 'left' | 'removed' | null;
  /** How much the room's AI inhabitants may speak to this member. */
  readonly aiLevel: AiLevel;
  /** Their messages are replaced by a placeholder before any model reads the room. */
  readonly keepOut: boolean;
  /** What they are told about the room inside the app; private to them. */
  readonly notify: NotifySetting;
  /** When they acknowledged the AI notice; null until they do. */
  readonly noticeSeenAt: Date | null;
  /** When they joined, or joined again: what the room said before that was never theirs to catch up on. */
  readonly joinedAt: Date;
}

/** A member's own settings in a room; each is changed on its own. */
export interface MemberPreferences {
  readonly aiLevel?: AiLevel;
  readonly keepOut?: boolean;
  readonly notify?: NotifySetting;
  /** Acknowledges the AI notice; the first acknowledgement is kept. */
  readonly noticeSeen?: true;
}

/** A locked room root: the room row, held after the actor's personal root and own account gate. */
export interface RoomLock {
  readonly shared: SharedScopeTx;
  readonly roomId: string;
}

/** Where a caller stands in a room, read under its lock. */
export interface Standing {
  readonly room: RoomRow;
  /** The caller's member row, open or ended; none if they never joined. */
  readonly own: MemberRow | undefined;
  /** A current member invited the caller. */
  readonly invited: boolean;
}

export interface RoomListRow {
  readonly room: RoomRow;
  readonly standing: 'member' | 'invited';
  /** The caller's own notification setting; none for a room they are only invited to. */
  readonly notify: NotifySetting | undefined;
}

/** A private room as it is first written. */
export interface NewPrivateRoom {
  readonly roomId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly makerAccountId: string;
  /** The look the maker chose, already checked against the vocabulary and the contrast rule. */
  readonly kit: object;
  readonly now: Date;
}

/**
 * Invite link rows. Writes and locked reads take a `RoomLock`, obtained after the caller's gates; the one unlocked read says which
 * room a secret belongs to, so the caller knows which room to lock.
 */
export interface LinkStore {
  /** The link a secret's hash names, and the room it is for, whether or not it still works. An unlocked read; nothing is decided by it. */
  byHash(scope: PersonalScopeTx, tokenHash: string): Promise<LinkRow | undefined>;
  /** The same read under the room's lock, to decide on. A link of another room is absent. */
  byHashIn(lock: RoomLock, tokenHash: string): Promise<LinkRow | undefined>;
  /** Every link of the room that has not been replaced or taken back, whoever made it (some may have run out). */
  active(lock: RoomLock): Promise<readonly LinkRow[]>;
  /**
   * Makes a link the live link of the member who made it: whichever link that member had not taken back is taken back first (run out
   * or not), other members' links are left alone, and the links that ended more than the retention ago are deleted.
   */
  replace(lock: RoomLock, link: NewLink): Promise<void>;
  /** Takes back every link of the room that has not been taken back, whoever made it. Returns whether there was one. */
  revokeAll(lock: RoomLock, now: Date): Promise<boolean>;
  /** Takes back every link this member made in this room, when they take it back, leave or are removed. Returns whether there was one. */
  revokeMadeBy(lock: RoomLock, accountId: string, now: Date): Promise<boolean>;
}

export interface ReceiptKey {
  readonly commandId: string;
  readonly operation: string;
  readonly requestHash: string;
  readonly outcomeVersion: number;
}
export type ReceiptLookup =
  | { readonly kind: 'new' }
  | { readonly kind: 'replay'; readonly outcome: unknown }
  | { readonly kind: 'refused'; readonly code: RoomRefusal };

/**
 * Room rows. Each method is one explicit query or write; none decides access. Writes and locked
 * reads take a `RoomLock`, obtained by the use case after the caller's gates.
 */
export interface RoomStore {
  /** Takes the room's root lock: FOR UPDATE for commands that change who is in, the status or roles, FOR SHARE otherwise. */
  lock(scope: PersonalScopeTx, roomId: string, mode: 'read' | 'write'): Promise<RoomLock | undefined>;
  standing(lock: RoomLock, accountId: string): Promise<Standing>;
  /** The locked room's own row, for work that has no caller (a resident's check). */
  roomRow(lock: RoomLock): Promise<RoomRow>;
  /** Which of these accounts are current members: not left and not removed. */
  membersAmong(lock: RoomLock, accountIds: readonly string[]): Promise<ReadonlySet<string>>;
  memberOf(lock: RoomLock, accountId: string): Promise<MemberRow | undefined>;
  /** The caller's open rooms and open invitations, newest first. */
  listFor(scope: PersonalScopeTx, accountId: string): Promise<readonly RoomListRow[]>;
  /**
   * For each of these rooms the caller is a member of with "All messages": how many shown messages from other people came after their
   * read marks, at most 99. Counted by the same rule as the channel list's dot (a message that is shown, with words, not a card that
   * points at a topic, not their own, not by an author the reader blocked and, with their AI Off, not a resident's own speech), over every discussion of the room; with no
   * mark in a discussion, only what came after they joined counts. The Feed's posts count by the time they last looked at the Feed.
   * One unlocked read of the caller's own figures; a room with none is absent.
   */
  unreadFor(
    scope: PersonalScopeTx,
    accountId: string,
    roomIds: readonly string[],
    blockedAuthors: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
  /**
   * Every account other than the caller that is or was a member of any of these rooms: the people whose messages the caller may
   * have blocked. A candidate list for the block check, never shown to anyone.
   */
  fellowsIn(scope: PersonalScopeTx, accountId: string, roomIds: readonly string[]): Promise<readonly string[]>;
  /** The notification setting of each of these accounts that is a current member; anyone else is absent. */
  notifyAmong(lock: RoomLock, accountIds: readonly string[]): Promise<ReadonlyMap<string, NotifySetting>>;
  /**
   * The rooms of these topics that are not closed and that the caller is a member of, ordered by name. A room the caller is not in is
   * never listed: nobody is told it is there. An unlocked read of rows that change rarely; it shows no member, count or activity.
   */
  forTopics(
    scope: PersonalScopeTx,
    accountId: string,
    topics: readonly { readonly kind: 'system' | 'planet'; readonly id: string }[],
  ): Promise<readonly RoomRow[]>;
  /**
   * How many private rooms this person made and has not deleted: what counts against their limit. One unlocked read of rows keyed by
   * the caller's own account.
   */
  madeBy(scope: PersonalScopeTx, accountId: string): Promise<number>;
  /** Whether a room row with this ID exists, deleted or not. An unlocked read that tells making a room from entering one. */
  exists(scope: PersonalScopeTx, roomId: string): Promise<boolean>;
  /**
   * Writes a new private room: its row, its General and its look, in the caller's transaction, before the room is locked. The
   * room has no member, topic or cast; the caller locks it next and joins its maker.
   */
  createPrivate(scope: PersonalScopeTx, room: NewPrivateRoom): Promise<void>;
  /** Changes the room's name. */
  rename(lock: RoomLock, name: string): Promise<void>;
  /** Gives the room a new look: a kit of the closed vocabulary, stored as the room's next revision. */
  setLook(lock: RoomLock, kit: object, now: Date): Promise<void>;
  /** Turns invitations by members other than the maker on or off. */
  setInvitesOpen(lock: RoomLock, open: boolean): Promise<void>;
  /** Gives the maker's role to a current member. */
  setMaker(lock: RoomLock, accountId: string): Promise<void>;
  /** The current members, with when each joined, oldest first: who the maker's role may pass to. */
  currentMembers(lock: RoomLock): Promise<readonly { readonly accountId: string; readonly joinedAt: Date }[]>;
  /**
   * Hides the room from everyone and refuses every command from now on (status `deleted`). The room lock is gone for good: no
   * later read finds the room. Idempotent: a second call keeps the first time. `now` is when it was deleted, which orders the sweep of
   * deleted rooms. A job removes the rows later.
   */
  markDeleted(lock: RoomLock, now: Date): Promise<void>;
  /** Joins (or rejoins) as an ordinary member. A new member starts at `aiLevel`; a person who comes back keeps their own settings. */
  join(lock: RoomLock, accountId: string, aiLevel: AiLevel, now: Date): Promise<void>;
  end(lock: RoomLock, accountId: string, by: 'left' | 'removed', now: Date): Promise<void>;
  /** How many current members the room has. */
  memberTotal(lock: RoomLock): Promise<number>;
  /** How many readers an engine room was made for (`made_for`); none for any room the matchmaker did not write. */
  madeFor(lock: RoomLock): Promise<number | undefined>;
  /** Changes the member's own settings and returns the row as it stands. */
  setPreferences(lock: RoomLock, accountId: string, patch: MemberPreferences, now: Date): Promise<MemberRow>;
  /** Which of these accounts keep their messages out of what AI reads, whether or not they are still members. */
  keepOutAmong(lock: RoomLock, accountIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** Queues a room hint in this transaction: something changed that members of the room should read again. Disposable. */
  announce(lock: RoomLock, now: Date): Promise<void>;
  invite(lock: RoomLock, input: { inviteeAccountId: string; inviterAccountId: string; now: Date }): Promise<void>;
  /** A member's message wakes a resting room: it is open again and its rest is over. Under the write lock; a room that is not resting is left alone. */
  wake(lock: RoomLock): Promise<void>;
  findReceipt(lock: RoomLock, key: ReceiptKey): Promise<ReceiptLookup>;
  beginReceipt(lock: RoomLock, key: ReceiptKey): Promise<void>;
  completeReceipt(lock: RoomLock, key: ReceiptKey, outcome: object): Promise<void>;
}

/** Earlier place of a caller, for the join rule. */
export const earlierPlaceOf = (own: MemberRow | undefined): EarlierPlace =>
  own === undefined || own.endedBy === null ? 'never' : own.endedBy;
