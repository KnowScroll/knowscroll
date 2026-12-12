import type { ConversationContentProjectionSchema, MessageReactionKind, PublicPersonRef } from '@knowscroll/contracts';
import type { z } from 'zod';
import type {
  Catalogue,
  ReadContentSequence,
  ReadLibraryReels,
  ReadReelForScroll,
  ResolveSnippetAnchor,
  StoredSnippetAnchor,
  ValidateSnippetAnchor,
} from '../../content/public.js';
import type { ReadVisitedAssets } from '../../experience/public.js';
import type { ReadGeographySceneInput } from '../../geography/public.js';
import type {
  FenceAccountPair,
  FenceOwnAccount,
  FencePersonalRecording,
  PersonalScopeTx,
  SharedScopeTx,
  WithPersonalScope,
} from '../../identity/public.js';
import type { MessageRef, ReactionKey, ResolvedMention } from '../../messages/public.js';
import type { Notices } from '../../notices/public.js';
import type { WatchSessionRow } from './watch-ports.js';
import type { UnnoticedQuestion } from './question-ports.js';
import type { LinkRow, NewLink } from './link-ports.js';
import type { StarSources } from './sky-ports.js';
import type { AllowanceRates } from '../domain/residents/allowance.js';
import type { AnswerSupportRecord } from '../domain/residents/answer-support.js';
import type { AskKind } from '../domain/residents/asks.js';
import { memberOf, residentOfRole, type CastMember } from '../domain/residents/cast.js';
import type { ContributionKind } from '../domain/residents/contribution.js';
import type { ResidentId, ResidentRole } from '../domain/residents/roles.js';
import { RULES, type RoomKind } from '../domain/kinds.js';
import type { AiLevel, EarlierPlace, NotifySetting, RoomRole, RoomStatus } from '../domain/membership.js';
import type { CapCounts, RefusalCap } from '../domain/residents/router.js';
import type { PlannedLine, SceneSettings } from '../domain/residents/scene.js';
import type { StarAct } from '../domain/sky.js';
import type { MessageTrigger, SceneTrigger, SpeechTrigger } from '../domain/residents/triggers.js';
import type { RequestFriendshipIfAllowed } from '../../social/public.js';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { ReelCaps, ReelCounts } from '../domain/reels.js';
import type { NewReelCard, NewReelRequest, ReelRequestView } from './reel-ports.js';
import type { CastDueJob, CastPassJob, PurgeRoomJob, SceneDueJob, ScenePassJob, SummariseJob } from '../events.js';
import type { ChannelReadFacts, FeedReadFacts } from '../domain/channels.js';
import type {
  FindQuery,
  FindRow,
  MemoryStaleCause,
  MemoryView,
  PostAuthor,
  ResidentFacts,
} from './residents/feed-ports.js';

/** `limit_reached`: the person already has the most private rooms they may make. It is the only refusal that tells the person why. */
export type RoomRefusal = 'invalid_input' | 'unavailable' | 'command_key_reused' | 'rate_limited' | 'limit_reached';
export type Result<T> =
  { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'refused'; readonly code: RoomRefusal };
export const refuse = (code: RoomRefusal): Result<never> => ({ kind: 'refused', code });
export const ok = <T>(value: T): Result<T> => ({ kind: 'ok', value });

export type ContentCard = z.infer<typeof ConversationContentProjectionSchema>;
export interface ContentRef {
  readonly assetId: string;
  readonly assetRevision: number;
}

/** The envelope every room answer names: the caller's account and epoch. */
export const roomEnvelope = (scope: PersonalScopeTx) => {
  if (scope.authority.actor.kind !== 'account') throw new Error('ROOMS_ACCOUNT_REQUIRED');
  return {
    version: 'rooms.v1' as const,
    scope: { accountId: scope.authority.actor.accountId, privacyEpoch: scope.authority.privacyEpoch },
  };
};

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
  readonly role: RoomRole;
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
  /** At least one current member is a moderator. */
  readonly hasModerator: boolean;
}

export interface RoomListRow {
  readonly room: RoomRow;
  readonly standing: 'member' | 'moderator' | 'invited';
  /** The caller's own notification setting; none for a room they are only invited to. */
  readonly notify: NotifySetting | undefined;
}

/** A room on the caller's map: where the caller stands in it (`none` for an outsider). */
export interface RoomStationRow {
  readonly room: RoomRow;
  readonly standing: 'member' | 'moderator' | 'invited' | 'none';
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
   * The rooms of these topics that are not closed, with the caller's standing in each, ordered by name.
   * An unlocked read of rows that change rarely; it shows no member, count or activity.
   */
  forTopics(
    scope: PersonalScopeTx,
    accountId: string,
    topics: readonly { readonly kind: 'system' | 'planet'; readonly id: string }[],
  ): Promise<readonly RoomStationRow[]>;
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
  join(lock: RoomLock, accountId: string, aiLevel: AiLevel, now: Date): Promise<RoomRole>;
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
  setStatus(lock: RoomLock, status: RoomStatus): Promise<void>;
  /** A member's message wakes a resting room: it is open again and its rest is over. Under the write lock; a room that is not resting is left alone. */
  wake(lock: RoomLock): Promise<void>;
  findReceipt(lock: RoomLock, key: ReceiptKey): Promise<ReceiptLookup>;
  beginReceipt(lock: RoomLock, key: ReceiptKey): Promise<void>;
  completeReceipt(lock: RoomLock, key: ReceiptKey, outcome: object): Promise<void>;
}

/** Earlier place of a caller, for the join rule. */
export const earlierPlaceOf = (own: MemberRow | undefined): EarlierPlace =>
  own === undefined || own.endedBy === null ? 'never' : own.endedBy;

// --- Discussions and messages -------------------------------------------------------------

export interface DiscussionRow {
  readonly discussionId: string;
  readonly roomId: string;
  /**
   * `general` is the room's own place to talk (one per room); `topic` is any other; `find` is a post of the Feed.
   */
  readonly kind: 'general' | 'topic' | 'find';
  readonly title: string;
  /**
   * The title is the first words of the message the topic began from, not what the starter typed. It is then another
   * person's words, shown only while that message is (`shownTitle`).
   */
  readonly titleDerived: boolean;
  /** A label the starter picked from a closed list; none for General and for a topic started without one. */
  readonly tag: TopicTag | null;
  readonly root: ContentRef | null;
  /** The address a person's post cites instead of a library asset (v3 R-8b); erased with the account that wrote it. */
  readonly source: string | null;
  /** A person wrote this find (a post, not a resident's find). It stays true when the account is gone. */
  readonly personPost: boolean;
  readonly originMessageId: string | null;
  /** Null once the starter's account was deleted. */
  readonly startedByAccountId: string | null;
  readonly pinned: boolean;
  readonly lastSequence: number;
  readonly lastChangeSequence: number;
  readonly lastActivityAt: Date;
  readonly createdAt: Date;
}

export type TopicTag = 'question' | 'debate' | 'explainer' | 'share';

export interface NewDiscussion {
  readonly discussionId: string;
  readonly title: string;
  readonly titleDerived: boolean;
  readonly tag: TopicTag | undefined;
  readonly root: ContentRef | undefined;
  readonly originMessageId: string | undefined;
  readonly startedByAccountId: string;
  /** The starter is told when a person answers: true only for a question (migration 0089). */
  readonly notifyAnswer?: boolean;
  /**
   * Makes this a member's post to the Feed (v3 R-8b): a find started by a person, rooted at `root` or citing `sourceUrl`, never both.
   */
  readonly post?: { readonly sourceUrl: string | undefined };
  readonly now: Date;
}

/** A stored message: a person's text or card, an AI inhabitant's contribution, or a tombstone. */
export interface MessageRow {
  readonly sequence: number;
  readonly changeSequence: number;
  readonly messageId: string;
  readonly commandId: string | null;
  readonly recordedAt: Date;
  /** A moderator removed it; the row keeps its place and number. */
  readonly hidden: boolean;
  /** The author's account, null for an AI inhabitant and for a tombstone. */
  readonly authorAccountId: string | null;
  /** The resident that wrote an AI message; null for a person's message and for a tombstone. */
  readonly residentId: ResidentId | null;
  readonly aiKind: ContributionKind | null;
  readonly text: string | null;
  readonly content: ContentRef | null;
  readonly note: string | null;
  /** Why a resident spoke on its own; none for a person's message and for an asked contribution. */
  readonly trigger: MessageTrigger | null;
  /** The topic a card names; set only on the card a topic started from a message leaves (D-167). */
  readonly topicDiscussionId: string | null;
  /** The sequence of the message of this discussion it answers; set only on a person's reply. */
  readonly replyToSequence: number | null;
  /**
   * What a card the Reel queue posted is: the Reel somebody asked for (`content` is the Reel) or "could not make this one" (`content` is the
   * Scroll). None for every other message. Such a message has no author (migration 0152).
   */
  readonly reelCard: 'ready' | 'failed' | 'failed_after_run' | null;
  /** The account that asked for the Reel the card is about; none once that account is deleted, and for every other message. */
  readonly reelAskedBy: string | null;
}

/**
 * A message found by ID inside one discussion, for a reply or a reaction. `removed` is true for a message a moderator hid, for a
 * tombstone and for a topic card (which has no words to answer): none of them can be replied to or reacted to.
 */
export interface RoomMessageRef extends MessageRef {
  /** The author's account, null for a resident and for a tombstone. */
  readonly authorAccountId: string | null;
}

/** One mention of a person or a resident that a message stores, with the sequence of the message it is on. */
export type StoredMention =
  | {
      readonly kind: 'person';
      readonly accountId: string;
      readonly start: number;
      readonly length: number;
      readonly sequence: number;
    }
  | {
      readonly kind: 'resident';
      readonly residentId: ResidentId;
      readonly start: number;
      readonly length: number;
      readonly sequence: number;
    };

export type NewMessage =
  | {
      readonly kind: 'person';
      readonly messageId: string;
      readonly commandId: string;
      readonly authorAccountId: string;
      readonly recordedAt: Date;
      readonly text?: string;
      readonly content?: ContentRef;
      readonly note?: string;
      /** A topic card: the discussion started from a message of this one. It has no words of its own. */
      readonly topicDiscussionId?: string;
      /** The sequence of the message of this discussion that this one answers. */
      readonly replyToSequence?: number;
    }
  | {
      readonly kind: 'ai';
      readonly messageId: string;
      readonly residentId: ResidentId;
      readonly aiKind: ContributionKind;
      readonly text: string;
      readonly recordedAt: Date;
      /** Why the resident spoke on its own; absent for an asked contribution. */
      readonly trigger?: SpeechTrigger | SceneTrigger;
    };

export interface Counters {
  readonly sequence: number;
  readonly changeSequence: number;
}

/** What a list row or a topic card says about a discussion: how much is in it, who spoke last, and what people found useful. */
export interface DiscussionFigures {
  /** Shown messages: not removed, not a deleted account's. */
  readonly replyCount: number;
  /** Marks of Useful on its messages. */
  readonly usefulCount: number;
  /** Someone other than its starter, or a resident, has written in it. */
  readonly answered: boolean;
  /** Who wrote the newest shown message: a person's account, or a resident's ID. */
  readonly lastReplyBy: { readonly accountId: string } | { readonly residentId: ResidentId } | undefined;
}

/** A shown message of the room's recent window, and the kind of discussion it sits in (never that discussion's title). */
export interface WindowMessage {
  readonly message: MessageRow;
  readonly discussionKind: 'general' | 'topic' | 'find';
}

/**
 * Discussion rows. Every method is one explicit query or write, inside the room's lock; none
 * decides access. Counters are atomic increments on the discussion row, so sends in one discussion
 * are gapless without a second lock.
 */
export interface DiscussionStore {
  exists(lock: RoomLock, discussionId: string): Promise<boolean>;
  load(lock: RoomLock, discussionId: string): Promise<DiscussionRow | undefined>;
  /** The room's discussions other than General, pinned first and then newest activity. */
  list(lock: RoomLock, limit: number): Promise<readonly DiscussionRow[]>;
  /** The room's topics (not General), with one tag when asked, the most recently active first, at most `limit`. */
  listTopics(
    lock: RoomLock,
    query: { readonly tag?: TopicTag; readonly limit: number },
  ): Promise<readonly DiscussionRow[]>;
  /** The figures a list or a topic card shows for these discussions. A discussion with no messages has zero of each. */
  figures(lock: RoomLock, discussionIds: readonly string[]): Promise<ReadonlyMap<string, DiscussionFigures>>;
  /**
   * The newest shown messages of the whole room recorded after `after` and no later than `through` (at most `limit`),
   * oldest first, each with the discussion it is in. A removed message and a deleted account's are not among them.
   */
  windowMessages(
    lock: RoomLock,
    query: { readonly after: Date; readonly through: Date; readonly limit: number },
  ): Promise<readonly WindowMessage[]>;
  /** How many shown messages recorded after `since` were written by someone other than this account (up to `limit`). */
  newMessagesFor(lock: RoomLock, accountId: string, since: Date, limit: number): Promise<number>;
  /** Marks a message Useful for this member, or takes the mark back. One mark per member per message. */
  setUseful(lock: RoomLock, messageId: string, accountId: string, marked: boolean, now: Date): Promise<void>;
  /** Which of these messages this member has marked Useful. */
  usefulAmong(lock: RoomLock, accountId: string, messageIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** The room's General discussion; every room has one. */
  general(lock: RoomLock): Promise<DiscussionRow | undefined>;
  /**
   * When the newest message **a person** wrote that a member can see was sent, anywhere in the room; none while no person has written.
   * A resident's words are not counted: the quiet pill must not make a room look busy because an AI answered (D-243).
   */
  lastMessageAt(lock: RoomLock): Promise<Date | undefined>;
  /** The pinned discussion with the newest pin, if any. */
  pinned(lock: RoomLock): Promise<DiscussionRow | undefined>;
  /**
   * For topics whose title is made from a message: whether that message is shown (not removed, its author's account not
   * deleted) and who wrote it. A discussion without such an origin is absent.
   */
  originsOf(
    lock: RoomLock,
    discussionIds: readonly string[],
  ): Promise<ReadonlyMap<string, { readonly shown: boolean; readonly authorAccountId: string | null }>>;
  create(lock: RoomLock, discussion: NewDiscussion): Promise<void>;
  setPinned(lock: RoomLock, discussionId: string, pinnedAt: Date | null): Promise<void>;
  /**
   * Makes a discussion's first words its own: the message becomes its origin and its title is marked as made from that message
   * (`title_derived`), so the title is read only while the message is (D-168). It is a second step because the origin is a foreign key
   * to a message that cannot exist before the discussion does, and the title check needs the origin.
   */
  setOrigin(lock: RoomLock, discussionId: string, messageId: string): Promise<void>;
  append(lock: RoomLock, discussionId: string, message: NewMessage): Promise<Counters>;
  messages(
    lock: RoomLock,
    discussionId: string,
    query: { readonly before?: number; readonly after?: number; readonly limit: number },
  ): Promise<readonly MessageRow[]>;
  messageById(lock: RoomLock, discussionId: string, messageId: string): Promise<MessageRow | undefined>;
  /** The message with this ID in this discussion (never another one's, nor another room's), for a reply or a reaction. */
  messageRef(lock: RoomLock, discussionId: string, messageId: string): Promise<RoomMessageRef | undefined>;
  /** The messages of this discussion at these sequences (what replies quote); one that does not exist is absent. */
  messagesAt(lock: RoomLock, discussionId: string, sequences: readonly number[]): Promise<readonly MessageRow[]>;
  /** Whether the person holds this reaction on this message now. `scopeId` is the discussion. */
  hasReaction(lock: RoomLock, reaction: ReactionKey): Promise<boolean>;
  /**
   * Puts the reaction on or takes it off, and gives the message a fresh change number so catch-up carries it again.
   * The caller has already seen that the state differs.
   */
  setReaction(lock: RoomLock, reaction: ReactionKey & { readonly present: boolean; readonly now: Date }): Promise<void>;
  /** The reactions on these messages of a discussion: who put which kind on which message. Nobody's blocks are applied here. */
  reactionsOf(
    lock: RoomLock,
    discussionId: string,
    sequences: readonly number[],
  ): Promise<readonly { readonly sequence: number; readonly kind: MessageReactionKind; readonly accountId: string }[]>;
  /** Stores the mentions of the message just appended at `sequence`, in the send's transaction. */
  saveMentions(
    lock: RoomLock,
    discussionId: string,
    sequence: number,
    mentions: readonly ResolvedMention[],
  ): Promise<void>;
  /** The stored mentions of these messages, in text order for each message. */
  mentionsOf(lock: RoomLock, discussionId: string, sequences: readonly number[]): Promise<readonly StoredMention[]>;
  /** A message of this room, in any discussion, by its ID (for starting a discussion from a card). */
  messageInRoom(
    lock: RoomLock,
    messageId: string,
  ): Promise<{ readonly discussionId: string; readonly message: MessageRow } | undefined>;
  /** Where messages of this room sit: their discussion, its title and their number. Messages that are gone are absent. */
  locate(
    lock: RoomLock,
    messageIds: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      {
        readonly discussionId: string;
        readonly discussionTitle: string;
        readonly titleDerived: boolean;
        readonly sequence: number;
      }
    >
  >;
  /** Hides or restores a message and gives it a fresh change number, so catch-up replaces the bubble. */
  setHidden(lock: RoomLock, discussionId: string, messageId: string, hiddenAt: Date | null): Promise<void>;
  saveSnippet(lock: RoomLock, messageId: string, anchor: StoredSnippetAnchor): Promise<void>;
  snippetsOf(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, StoredSnippetAnchor>>;
  snippetOfMessage(
    lock: RoomLock,
    discussionId: string,
    messageId: string,
  ): Promise<{ readonly target: ContentRef; readonly anchor: StoredSnippetAnchor } | undefined>;
}

// --- Presence -----------------------------------------------------------------------------

/**
 * Who has the room open: one lease row per member, renewed by their own device and read only while fresh.
 * Written only by the member's own presence command, never derived from messages or from another module.
 */
export interface PresenceStore {
  /**
   * Renews the member's lease; `began` when they had none that was still fresh at `now`. A lease that was still fresh also adds the time
   * since the member's last beat to the room's present-time for the UTC day (the person-hours of the allowance), in the same call.
   */
  renew(lock: RoomLock, accountId: string, now: Date, leaseMs: number): Promise<'began' | 'renewed'>;
  /** Ends the member's lease; whether they had one. */
  clear(lock: RoomLock, accountId: string): Promise<boolean>;
  /**
   * Members whose lease is newer than `since`, most recently renewed first, at most `limit`. This is who has the room open, whatever
   * their AI level: the "N here" header and the People panel are about people. Residents decide with `freshForResidents`.
   */
  fresh(lock: RoomLock, since: Date, limit: number): Promise<readonly string[]>;
  /**
   * The members present for residents: a lease newer than `since`, a current member, and an AI level that is not Off (`adapters/resident-presence.ts`).
   * Every place a resident decides to wake, spend or speak, or rechecks that someone is here, reads this and never `fresh`.
   */
  freshForResidents(lock: RoomLock, since: Date, limit: number): Promise<readonly string[]>;
  /**
   * The member closed the room: the lease ends now but the time they were last here is kept, so the people panel can say how long ago.
   * Whether the lease was still fresh.
   */
  end(lock: RoomLock, accountId: string, now: Date, leaseMs: number): Promise<boolean>;
  /** The room's current members with when each was last here (none for one who never opened the room), the most recent first, at most `limit`. */
  roster(lock: RoomLock, limit: number): Promise<readonly RosterEntry[]>;
}

/** A current member and when their device last had the room open. */
export interface RosterEntry {
  readonly accountId: string;
  readonly lastSeenAt: Date | undefined;
}

// --- The channel list and read marks ------------------------------------------------------

/** Who a channel read is for: their account, whether their AI is Off (they are told nothing of what a resident said on its own), and when they joined. */
export interface ChannelViewer {
  readonly accountId: string;
  readonly aiOff: boolean;
  readonly joinedAt: Date;
  /** Accounts the reader blocked: what they wrote is never new for the reader. */
  readonly blockedAuthors: readonly string[];
}

/** What the Feed row says: its newest post the reader may see, and what is new in it for them. */
export interface FeedFacts extends FeedReadFacts {
  /** The newest post (a find or a member's post) the reader may be told of, from anyone; none while the Feed has none. */
  readonly newestPost: { readonly discussionId: string; readonly at: Date; readonly author: PostAuthor } | undefined;
}

/**
 * How far each member has read in each discussion (migration 0141) and what that says about a list row. Private to the member: only
 * their own mark is ever read, and only for the discussions a list names. Every method is one explicit query inside the room's lock.
 */
export interface ChannelStore {
  /**
   * For each of these discussions: the newest message from someone else the reader may be told is new (shown, not a card, not a
   * deleted account's, not their own, not by an author the reader blocked, and for a reader whose AI is Off not a resident's own
   * speech), and the reader's mark.
   */
  readFacts(
    lock: RoomLock,
    viewer: ChannelViewer,
    discussionIds: readonly string[],
  ): Promise<ReadonlyMap<string, ChannelReadFacts>>;
  /** The Feed's newest post and what is new in it: the same rules over the room's posts, with the latest mark on any of them as the time they looked. */
  feedFacts(lock: RoomLock, viewer: ChannelViewer): Promise<FeedFacts>;
  /** The number of the newest message of a discussion of this room, shown or not; none when the discussion is not in this room. */
  newestSequence(lock: RoomLock, discussionId: string): Promise<number | undefined>;
  /**
   * Moves the member's mark in a discussion to `to` unless it is already further, and says where it stands. One atomic upsert, so two
   * devices never move it back. The time of the look moves forward each time: the Feed reads it.
   */
  advance(lock: RoomLock, accountId: string, discussionId: string, to: number, now: Date): Promise<number>;
  /** Deletes the member's marks in this room: they left or were removed. */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
}

// --- AI turns -----------------------------------------------------------------------------

/** What set an AI turn going: a member's ask, or the reason a resident spoke on its own. */
export type TurnTrigger = 'asked' | SpeechTrigger | SceneTrigger;

export type TurnState = 'queued' | 'completed' | 'declined' | 'failed' | 'refused';

/**
 * An answer the model already gave, that passed its checks, and the room paid for, kept on its turn while posting is put off
 * for someone typing. It is posted as it is; nothing is checked or asked again.
 */
export interface HeldAnswer {
  readonly kind: ContributionKind;
  readonly text: string;
  readonly attemptId: string;
  /**
   * How the answer came out (D-301). Every answer this code holds has it, and says it cleared. A held answer without it was held
   * by a worker from before the check; it is never posted, because nothing is known about it (`cast-pass.ts`).
   */
  readonly support?: AnswerSupportRecord;
}

export interface AiTurnRow {
  readonly turnId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  /** The member who asked; none for an unprompted turn, and none once the asker's account is deleted. */
  readonly requestedByAccountId: string | null;
  readonly state: TurnState;
  readonly createdAt: Date;
  readonly trigger: TurnTrigger;
  /** What a member asked (`ask`, `challenge`, `other_side`, `about` or `mention`); none for an unprompted turn. */
  readonly askKind: AskKind | null;
  /** The message an unprompted turn answers, or the one a pointed ask or a mention is about; none for a plain ask. */
  readonly causeMessageId: string | null;
  /** The answer held back while someone types; none otherwise. */
  readonly held: HeldAnswer | null;
}

/** The ask an AI message answers. `byAccountId` is none once the asker's account was deleted. */
export interface AskedFor {
  readonly kind: AskKind;
  readonly byAccountId: string | null;
  readonly aboutMessageId: string | null;
}

export interface AiProvenance {
  readonly roleVersion: string;
  readonly promptVersion: string;
  readonly model: string;
  readonly attemptId: string | undefined;
}

/**
 * The result of settling a queued turn. `support` is how the answer came out (D-301): kept with the turn, it holds IDs of public
 * library passages and counts and never a word.
 */
export type TurnOutcome =
  | {
      readonly state: 'declined' | 'failed';
      readonly at: Date;
      readonly dispatched: boolean;
      readonly support?: AnswerSupportRecord;
    }
  | {
      readonly state: 'completed';
      readonly at: Date;
      readonly messageId: string;
      readonly provenance: AiProvenance;
      readonly support?: AnswerSupportRecord;
    };

/** An unprompted turn the router decided: allowed (queued for the worker) or refused (settled at once, posts nothing). */
export interface NewDecision {
  readonly turnId: string;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  readonly trigger: SpeechTrigger;
  readonly causeMessageId: string;
  readonly decision: { readonly kind: 'allowed' } | { readonly kind: 'refused'; readonly cap: RefusalCap };
  readonly counts: CapCounts;
  readonly now: Date;
}

/** Why a turn that was already paid for was not posted, or a scene stopped, kept on the turn. */
export type DroppedReason = 'nobody_here_at_post' | 'human_spoke' | 'typing_hold';

/** The lines of a scene that passed code's checks and the support check, kept until they are said. */
export interface ScenePlan {
  readonly lines: readonly PlannedLine[];
  /** The attempt that planned them. */
  readonly attemptId: string;
  /** How the scene's lines came out of the support check; the same record every posted line carries. */
  readonly support?: AnswerSupportRecord;
}

/** The first row of a scene or a greeting, as the router decided it. */
export interface NewScene {
  readonly turnId: string;
  readonly discussionId: string;
  /** The resident whose line comes first. */
  readonly residentId: ResidentId;
  readonly trigger: SceneTrigger;
  readonly decision: { readonly kind: 'allowed' } | { readonly kind: 'refused'; readonly cap: RefusalCap };
  readonly counts: CapCounts;
  /**
   * The lines the scene may still say after its first, held against the room's allowance and its hourly ceiling from now until they are
   * said or the scene stops: `maxLines - 1` for a scene, none for a welcome or a refusal.
   */
  readonly reservedLines: number;
  readonly now: Date;
}

/** A scene's first row, as the worker reads it. */
export interface SceneRow {
  readonly turnId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly trigger: SceneTrigger;
  readonly state: TurnState;
  readonly residentId: ResidentId;
  readonly createdAt: Date;
  /** The lines still to be said; none before the plan is kept and none once the scene has ended. */
  readonly plan: ScenePlan | undefined;
  /** How many lines of the scene were posted. */
  readonly posted: number;
  readonly dropped: DroppedReason | undefined;
}

/** A later line of a scene: a completed turn with its message. */
export interface NewSceneLine {
  readonly turnId: string;
  readonly sceneId: string;
  readonly line: number;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  readonly messageId: string;
  readonly trigger: SceneTrigger;
  readonly counts: CapCounts;
  readonly provenance: AiProvenance;
  readonly support?: AnswerSupportRecord;
  readonly now: Date;
}

/**
 * The room's AI turns, asked or unprompted: the rate-bound ledger and the provenance of every AI message. An AI
 * message cannot exist without a row here that names what set it going (D-068, D-164).
 */
export interface AiStore {
  /**
   * Asks counted against the bounds: the room's over the UTC day and the person's over the last hour.
   * Queued, answered and declined asks count, and failed ones that reached the provider (`dispatched`); only an
   * ask that never reached the provider is not counted. `personRequests` is every ask of the person, whatever
   * became of it.
   */
  countAsks(
    lock: RoomLock,
    query: { readonly accountId: string; readonly dayStart: Date; readonly hourStart: Date },
  ): Promise<{ readonly room: number; readonly person: number; readonly personRequests: number }>;
  /**
   * Asks of this discussion still queued and not lapsed at `now`, by resident. A resident preparing an unprompted answer
   * is not one: it never stops a member from asking.
   */
  openAsks(lock: RoomLock, discussionId: string, now: Date): Promise<readonly ResidentId[]>;
  /** The caller's newest ask of this discussion that ended without a contribution since `since`. */
  lastUnansweredAsk(
    lock: RoomLock,
    discussionId: string,
    accountId: string,
    since: Date,
  ): Promise<{ readonly residentId: ResidentId; readonly state: 'declined' | 'failed' } | undefined>;
  /** Writes a member's ask as a queued turn. */
  insertAsk(lock: RoomLock, ask: AiTurnRow & { readonly commandId: string }): Promise<void>;
  /** For these AI messages, what the member asked that they answer: the kind, who asked and which message it was about. */
  askedFor(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, AskedFor>>;
  /** The turn by ID inside the room's lock, for the worker's apply step. */
  read(lock: RoomLock, turnId: string): Promise<AiTurnRow | undefined>;
  /**
   * Settles a queued turn and clears any held answer. A turn that reached the provider stays counted: settling never
   * lowers `dispatched`, so a later "nothing was sent" cannot take back a call that was paid for.
   */
  settle(lock: RoomLock, turnId: string, outcome: TurnOutcome): Promise<void>;
  /**
   * Keeps the answer the model gave while posting is put off. The turn is marked as having reached the provider in the same
   * statement, so it counts against the caps whatever becomes of the words.
   */
  hold(lock: RoomLock, turnId: string, held: HeldAnswer): Promise<void>;
  /**
   * The ask a job names, found without a room lock from the job's own universe, with the asker only if that
   * universe belongs to them. The worker uses it to learn which room to lock.
   */
  forJob(scope: PersonalScopeTx, turnId: string): Promise<AiTurnRow | undefined>;
  /** Whether a turn, allowed or refused, already exists for this message and trigger. */
  decidedFor(lock: RoomLock, causeMessageId: string, trigger: SpeechTrigger): Promise<boolean>;
  /** The counts the unprompted caps compare at `now`, for the resident that would speak and the message's author. */
  capCounts(
    lock: RoomLock,
    query: {
      readonly now: Date;
      /** The resident that would speak; none when the room has no resident of the role the trigger asks for. */
      readonly residentId: ResidentId | undefined;
      readonly authorAccountId: string | null;
    },
  ): Promise<CapCounts>;
  /** Writes the router's decision as a turn row, in the same transaction as what follows from it. */
  insertDecision(lock: RoomLock, decision: NewDecision): Promise<void>;

  // --- Scenes and greetings (v6 5.4) ---------------------------------------------------------

  /**
   * Writes the first row of a scene or a greeting: allowed (queued, it will pay for the model call) or refused by a cap (settled at
   * once, posts nothing). The row's ID is the scene's, so the same window decided twice writes one row; false when it already exists.
   */
  insertScene(lock: RoomLock, scene: NewScene): Promise<boolean>;
  /** A scene's first row, with the planned lines that remain and how many of its lines were posted. */
  readScene(lock: RoomLock, turnId: string): Promise<SceneRow | undefined>;
  /**
   * Keeps the lines that passed the checks on the scene's first row, and marks the turn as having reached the provider. The lines held
   * back for the scene shrink to the ones the plan kept after its first.
   */
  keepPlan(lock: RoomLock, turnId: string, plan: ScenePlan): Promise<void>;
  /**
   * Writes a later line of a scene as a turn of its own, completed with its message: the ledger counts exactly the lines that were said.
   * The line stops being held back for the scene, since it now counts as a turn.
   */
  insertLine(lock: RoomLock, line: NewSceneLine): Promise<void>;
  /** Ends a scene: its plan is cleared, the lines it held back and did not say are given back, and, when a reason is given, the reason is kept on its first row. */
  endScene(lock: RoomLock, turnId: string, dropped?: DroppedReason): Promise<void>;
  /** Keeps why a turn that was paid for was not posted. The turn is settled by `settle`. */
  markDropped(lock: RoomLock, turnId: string, reason: DroppedReason): Promise<void>;
  /**
   * Ends the room's scenes whose jobs are taken to be lost: a first row still queued, or a plan still kept, that was made before
   * `before`. A queued first row ends `failed` and counted (the call may have been made); a kept plan is cleared.
   */
  lapseScenes(lock: RoomLock, before: Date, at: Date): Promise<void>;
}

/** What the router reads about a room that no other store holds. */
export interface CastStore {
  /** Current members whose AI level is not Off. */
  listeners(lock: RoomLock): Promise<number>;
  /** Person messages after `sequence` in a discussion by anyone but the author, and AI messages after it. */
  activityAfter(
    lock: RoomLock,
    discussionId: string,
    sequence: number,
    authorAccountId: string | null,
  ): Promise<{ readonly byOthers: number; readonly byAi: number }>;
  /** How many messages (of any kind but a tombstone) the account has written in the room. */
  messagesBy(lock: RoomLock, accountId: string): Promise<number>;
  /** Until when someone is typing in the discussion, if anyone is (D-165). Never says who. */
  typingUntil(lock: RoomLock, discussionId: string, now: Date): Promise<Date | undefined>;
  // --- Scenes and the allowance (v6 5.4, 5.5) ----------------------------------------------

  /** What a scene is decided from, beyond the room's caps: when the last scene began, whether residents wait for a person, who has spoken this hour. */
  sceneFacts(lock: RoomLock, now: Date): Promise<SceneRoomFacts>;
  /** Whether the room reasoning scope ran out of budget on the UTC day of `now`: residents rest everywhere until it is over. */
  scopeSpent(lock: RoomLock, now: Date): Promise<boolean>;
  /** Notes that the scope ran out of budget today (idempotent), and forgets the days of more than a week ago. */
  noteScopeSpent(lock: RoomLock, now: Date): Promise<void>;
  /**
   * The people who may be asked in to a scene: present for residents since `since` (a fresh lease, a current member, AI level not Off) who also
   * do not keep their messages out, the one who has been quiet longest first (one who never wrote first), then by account.
   */
  askInCandidates(lock: RoomLock, since: Date, limit: number): Promise<readonly string[]>;
}

/** What a scene is decided from, read under the room lock. */
export interface SceneRoomFacts {
  /** When the newest scene began, whatever became of it; refused scenes and ones that never reached the provider do not count. */
  readonly lastSceneAt: Date | undefined;
  /** The room's newest scene line is later than its newest human message: residents wait for a person. */
  readonly afterScene: boolean;
  /** Unprompted turns of each resident in the last hour that cost a call. */
  readonly residentLastHour: Readonly<Partial<Record<ResidentId, number>>>;
}

// --- Where a member left off, and the summary of a window ---------------------------------

/** A member's own place in a room: the last time their device had it open, and the away mark of a long return. */
export interface ReadPosition {
  readonly hereUntil: Date;
  /** When they left, set when they came back after a long absence to enough new messages; none otherwise. */
  readonly awaySince: Date | undefined;
  /** The window of the summary written for that return. */
  readonly awayWindow: number | undefined;
}

/**
 * Where members left off (migration 0076): one private row per member per room, written only by the member's own
 * presence command. It is never read for anyone else, never sent, and carries no content.
 */
export interface PositionStore {
  /** Notes that the member's device has the room open at `now` and returns the row as it stood before. */
  touch(lock: RoomLock, accountId: string, now: Date): Promise<ReadPosition | undefined>;
  read(lock: RoomLock, accountId: string): Promise<ReadPosition | undefined>;
  /** Records a long return: when they left and the window of the summary written for it. */
  markAway(lock: RoomLock, accountId: string, away: { readonly since: Date; readonly window: number }): Promise<void>;
  /** The member has read it. */
  dismissAway(lock: RoomLock, accountId: string): Promise<void>;
  /** Their row goes when they leave or are removed. */
  forget(lock: RoomLock, accountId: string): Promise<void>;
}

export type SummaryState = 'queued' | 'ready' | 'declined' | 'failed' | 'stale';

/** One window's summary: a resident's words about what the room said, cached for everyone who returns in the window. */
export interface SummaryRow {
  readonly summaryId: string;
  readonly roomId: string;
  readonly windowNo: number;
  /** The resident whose words the summary is (`awayResident`). */
  readonly residentId: ResidentId;
  readonly state: SummaryState;
  readonly coversFrom: Date;
  readonly coversThrough: Date;
  /** The words; only while the summary is `ready`. */
  readonly body: string | null;
  readonly createdAt: Date;
}

export interface NewSummary {
  readonly summaryId: string;
  readonly residentId: ResidentId;
  readonly windowNo: number;
  readonly coversFrom: Date;
  readonly coversThrough: Date;
  readonly now: Date;
}

/** How a queued summary ended. A summary that reached the provider stays dispatched whatever happens next. */
export type SummaryOutcome =
  | { readonly state: 'failed'; readonly at: Date; readonly dispatched: boolean }
  | { readonly state: 'declined'; readonly at: Date; readonly provenance: AiProvenance }
  | { readonly state: 'ready'; readonly at: Date; readonly body: string; readonly provenance: AiProvenance };

/**
 * The summaries of a room's windows (migration 0076). The unique key (room, window) is the cap: a window is claimed
 * once however many members return in it. A summary is the ledger of its own call.
 */
export interface SummaryStore {
  /** Claims the window with a queued summary, or answers the one that already holds it. */
  claim(lock: RoomLock, summary: NewSummary): Promise<{ readonly claimed: boolean; readonly summary: SummaryRow }>;
  read(lock: RoomLock, summaryId: string): Promise<SummaryRow | undefined>;
  forWindow(lock: RoomLock, windowNo: number): Promise<SummaryRow | undefined>;
  /** Settles a queued summary. A summary that reached the provider keeps `dispatched` whatever a later step believes. */
  settle(lock: RoomLock, summaryId: string, outcome: SummaryOutcome): Promise<void>;
  /**
   * Erases the words of every ready summary that covered what was just removed: a message recorded at `coveringAt` (a
   * moderator removed it), or any message `byAccount` wrote (they keep their messages out of what AI reads now). The window
   * is not written again.
   */
  markStale(lock: RoomLock, cause: { readonly coveringAt: Date } | { readonly byAccount: string }): Promise<void>;
}

// --- The sky and debates (migration 0085) ------------------------------------------

/** The act of a stored star: a Useful answer or a closed debate. */
export type StarActName = StarAct;

export interface StarRecord {
  readonly starId: string;
  readonly act: StarAct;
  readonly sourceKey: string;
  readonly at: Date;
  readonly day: string;
  readonly constellationNo: number;
}

export interface ConstellationRow {
  readonly no: number;
  readonly completedAt: Date;
  readonly candidates: readonly [string, string, string];
  readonly voteClosesAt: Date;
  readonly name: string | null;
}

/** What a station needs of a room's sky, read without a room lock. */
export interface SkyFigures {
  readonly stars: number;
  /** The latest finished constellation has a name. */
  readonly latestIsNamed: boolean;
  readonly latestName: string | undefined;
}

/**
 * The room's stars and constellations. A star names no account. `lock` takes the room's sky lock, the last lock of a
 * transaction: the daily count, the unique insert and the constellation check that follow are exact under it.
 */
export interface SkyStore {
  lock(lock: RoomLock): Promise<void>;
  hasStar(lock: RoomLock, act: StarActName, sourceKey: string): Promise<boolean>;
  starsOn(lock: RoomLock, day: string): Promise<number>;
  starTotal(lock: RoomLock): Promise<number>;
  insertStar(lock: RoomLock, star: StarRecord): Promise<void>;
  latestStars(
    lock: RoomLock,
    limit: number,
  ): Promise<readonly { act: StarActName; sourceKey: string; day: string; constellation: number }[]>;
  /**
   * The rows that stars of these acts point at: the marked answers. Read only for a sky read, which has no star's account to give:
   * a star holds none, so who wrote an answer is found from the message itself (D-341).
   */
  sources(lock: RoomLock, keys: { readonly answers: readonly string[] }): Promise<StarSources>;
  /**
   * Where each of these messages stands among the stars of its constellation, for the answers that earned one (D-346): the
   * first star of a constellation is place 1. A message that earned none is absent.
   */
  placesOf(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  constellations(lock: RoomLock): Promise<readonly ConstellationRow[]>;
  insertConstellation(lock: RoomLock, row: Omit<ConstellationRow, 'name'>): Promise<void>;
  name(lock: RoomLock, no: number, name: string, at: Date): Promise<void>;
  /** Votes for each of the three names of constellation `no`. */
  votes(lock: RoomLock, no: number): Promise<readonly [number, number, number]>;
  yourVote(lock: RoomLock, no: number, accountId: string): Promise<0 | 1 | 2 | undefined>;
  setVote(lock: RoomLock, no: number, accountId: string, candidate: 0 | 1 | 2, now: Date): Promise<void>;
  /**
   * Deletes what a member contributed here that is theirs to take back when they leave or are removed: their votes on
   * constellation names and debates. A star they earned has no account and stays.
   */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
  /** The sky of each of these rooms, for the stations of a map. */
  figures(scope: PersonalScopeTx, roomIds: readonly string[]): Promise<ReadonlyMap<string, SkyFigures>>;
}

export interface DebateRow {
  readonly discussionId: string;
  readonly sides: readonly [string, string];
  readonly closesAt: Date;
  readonly state: 'open' | 'closed';
  readonly winner: 'a' | 'b' | null;
}

export interface DebateStore {
  insert(
    lock: RoomLock,
    debate: { discussionId: string; sides: readonly [string, string]; closesAt: Date },
  ): Promise<void>;
  load(lock: RoomLock, discussionId: string, rowLock: 'none' | 'share'): Promise<DebateRow | undefined>;
  tally(lock: RoomLock, discussionId: string): Promise<{ readonly a: number; readonly b: number }>;
  yourVote(lock: RoomLock, discussionId: string, accountId: string): Promise<'a' | 'b' | undefined>;
  setVote(lock: RoomLock, discussionId: string, accountId: string, side: 'a' | 'b', now: Date): Promise<void>;
  /**
   * Closes every open debate of the room whose time has come, and answers the ones this call closed with their tallies,
   * so each earns its star once even when two members' commands meet it together.
   */
  closeDue(
    lock: RoomLock,
    now: Date,
    decide: (tally: { readonly a: number; readonly b: number }) => { readonly winner: 'a' | 'b' | undefined },
  ): Promise<readonly { readonly discussionId: string; readonly voters: number }[]>;
}

// --- Watch together (migration 0094) ---------------------------------------------------------

/**
 * The rows of Watch together. Every method is one explicit query inside the room's lock; none decides access or a count. The use case
 * takes the room root first and then the session row (`share` to join or leave, `update` to settle or stop). Nothing here reads or
 * writes a playback position: there is none to keep (D-256).
 */
export interface WatchStore {
  /** The room's session that has not been stopped, if any. It may be past its end until a member command settles it. */
  live(lock: RoomLock, rowLock: 'none' | 'share' | 'update'): Promise<WatchSessionRow | undefined>;
  /** The room's newest session, stopped or not. */
  latest(lock: RoomLock): Promise<WatchSessionRow | undefined>;
  insert(
    lock: RoomLock,
    session: {
      readonly sessionId: string;
      readonly assetId: string;
      readonly assetRevision: number;
      readonly title: string;
      readonly durationMs: number;
      readonly startedBy: string;
      readonly startsAt: Date;
    },
  ): Promise<void>;
  /** Puts a person among the session's viewers; false when they already were. */
  addViewer(lock: RoomLock, sessionId: string, accountId: string): Promise<boolean>;
  /** Takes a person out; false when they were not in. */
  removeViewer(lock: RoomLock, sessionId: string, accountId: string): Promise<boolean>;
  /** Everyone who joined the session, as accounts, in no order a reader could use. */
  viewers(lock: RoomLock, sessionId: string): Promise<readonly string[]>;
  /** Marks an unstopped session stopped at `at`, once. False when another command stopped it first. */
  stop(lock: RoomLock, sessionId: string, at: Date): Promise<boolean>;
  /** Deletes the viewers of a session. */
  clearViewers(lock: RoomLock, sessionId: string): Promise<void>;
  /** How many sessions the room started at or after `since`. */
  startedSince(lock: RoomLock, since: Date): Promise<number>;
  /** Deletes this room's sessions that were stopped before `before` (their viewers went when they stopped). */
  purge(lock: RoomLock, before: Date): Promise<void>;
  /** Deletes what this person has in the room's sessions and empties the link that says they shared one (leaving, removal). */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
  /** Which of these rooms have a session that has not been stopped and whose Reel has not run out at `now`, for a station on a map. */
  liveRooms(scope: PersonalScopeTx, roomIds: readonly string[], now: Date): Promise<ReadonlySet<string>>;
}

// --- Questions left for people (migration 0089) -------------------------------------------

/**
 * The notice state of the questions left for people. Every method is one explicit query inside the room's lock; none decides access. Whether
 * a question is still open is read from its messages, never stored.
 */
export interface QuestionStore {
  /** How many of the room's questions no person but their starter has spoken in. A question whose starter's account is gone is not waiting for anyone. */
  waiting(lock: RoomLock): Promise<number>;
  /**
   * The caller's own questions they asked to be told about, have not noticed, and a person other than `skipping` has spoken in; newest
   * first, at most `limit`, each with its first such person. The caller skips the people they blocked and the people with no profile to name,
   * so a question is told by the first person it can name, however many others spoke before them.
   */
  unnoticed(
    lock: RoomLock,
    accountId: string,
    limit: number,
    skipping: ReadonlySet<string>,
  ): Promise<readonly UnnoticedQuestion[]>;
  /**
   * Ends the starter's notice on their questions in this room: the switch is turned off and the marker is cleared. Done when they leave
   * or are removed, as their place and votes are, because both are theirs and mean nothing without the membership.
   */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
  /**
   * Sets whether the starter is told and/or records that they noticed an answer. Undefined when the discussion is not a question in this
   * room that this account started, so a refusal never says which.
   */
  setNotice(
    lock: RoomLock,
    input: {
      readonly discussionId: string;
      readonly accountId: string;
      readonly notify?: boolean;
      readonly noticedAt?: Date;
    },
  ): Promise<{ readonly notify: boolean } | undefined>;
}

// --- What the application needs from outside ----------------------------------------------

/**
 * The rows of the Reel queue, read and written by a member's own use cases inside the personal scope and the room's lock. Every method is
 * one statement; none decides access or counts anything but what it is asked.
 */
export interface ReelStore {
  /**
   * Takes the world's one lock for counting and joining (a transaction advisory lock, held to the end of the transaction), so two asks
   * that reach the same limit or the same recipe cannot both pass. Taken after the room, before any request is read.
   */
  holdQueue(lock: RoomLock): Promise<void>;
  /** The live request of a recipe anywhere in the world: oldest first, whether the room is this one or another. */
  liveOfRecipe(
    lock: RoomLock,
    recipeKey: string,
  ): Promise<
    { readonly state: 'queued' | 'making'; readonly attemptId: string | null; readonly inThisRoom: boolean } | undefined
  >;
  /** What the UTC day has counted for this person, this room and the world (see `countsAgainstLimits`: a failure counts when the engine had run; joined asks are not the world's). */
  counts(lock: RoomLock, ask: { readonly day: string; readonly accountId: string }): Promise<ReelCounts>;
  /**
   * Which of these recipes failed on this UTC day after cutroom-v2 had run and finished its job (`engine_ran`): they are not asked for again
   * from a room until the next day. `day` is `YYYY-MM-DD`, compared with the UTC date the request closed on.
   */
  failedAfterRun(lock: RoomLock, recipeKeys: readonly string[], day: string): Promise<ReadonlySet<string>>;
  insert(lock: RoomLock, request: NewReelRequest): Promise<void>;
  /** How many other recipes are live in the world and were asked for before this one. */
  ahead(lock: RoomLock, recipeKey: string): Promise<number>;
  /** The newest request for each of these messages of the room, with where it stands. */
  viewOf(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, ReelRequestView>>;
  /** Whether the discussion already holds a Reel card for this Reel asset. */
  hasCard(lock: RoomLock, discussionId: string, assetId: string): Promise<boolean>;
  /** Appends a card to the discussion (the next sequence and change number) and returns its message ID. */
  postCard(lock: RoomLock, discussionId: string, card: NewReelCard, now: Date): Promise<string>;
}

/** A person the caller can name: a public profile, by account. */
export interface PersonLookup {
  byAccounts(scope: PersonalScopeTx, accountIds: readonly string[]): Promise<ReadonlyMap<string, PublicPersonRef>>;
  /** The account behind a public person ID, for moderators naming whom to remove. */
  accountOf(scope: PersonalScopeTx, personId: string): Promise<string | undefined>;
  /** Whether the account has a claimed sharing profile. */
  hasProfile(scope: PersonalScopeTx, accountId: string): Promise<boolean>;
  /** The accounts that hold these handles (lower case): only a claimed profile of an active account is found. */
  byHandles(
    scope: PersonalScopeTx,
    handles: readonly string[],
  ): Promise<readonly { readonly accountId: string; readonly handle: string }[]>;
}

/** Which of these accounts the caller has blocked (their words are collapsed for the caller only). */
export type BlockedLookup = (
  scope: PersonalScopeTx,
  accountId: string,
  candidates: readonly string[],
) => Promise<ReadonlySet<string>>;

/**
 * Which of these accounts have blocked the caller. Server-only: the answer decides only whether a notice is written for the
 * blocker and is never shown to anyone, so the caller can never learn of a block.
 */
export type BlockersLookup = BlockedLookup;

export interface FriendLookup {
  /** The friend with this public person ID, if the caller and that person are current friends. */
  byPerson(scope: PersonalScopeTx, accountId: string, personId: string): Promise<string | undefined>;
}

export type ReadContent = (scope: PersonalScopeTx, refs: readonly ContentRef[]) => Promise<readonly ContentCard[]>;

// --- The residents' feed and the room's memory (migration 0091) -----------------------------------

/**
 * The feed and the memory as a member's own use cases read them, inside the personal scope and the room's lock. The heartbeat's own
 * store, which has no person and no lock of a personal scope, is `FeedStore` in `feed-ports.ts`.
 */
export interface FeedReadStore {
  /**
   * The room's posts, at most `query.limit`: `new` newest first, `top` the posts of the window with the most votes first, `hot` the
   * newest hundred in the order of `new` for code to rank. A post whose first message was removed, or whose account is gone, is
   * left out.
   */
  finds(lock: RoomLock, query: FindQuery): Promise<readonly FindRow[]>;
  /** One resident's facts for its profile (v3 R-8b). */
  residentFacts(lock: RoomLock, residentId: ResidentId): Promise<ResidentFacts>;
  memory(lock: RoomLock): Promise<MemoryView | undefined>;
  /** Erases the words of a derived memory that read what was just removed, kept out or deleted. */
  markMemoryStale(lock: RoomLock, cause: MemoryStaleCause): Promise<void>;
}

/** A person's posts to the Feed and the votes on every post (migration 0098), inside the personal scope and the room's lock. */
export interface PostStore {
  /** How many posts this member has made in this room since `since`. */
  postsSince(lock: RoomLock, accountId: string, since: Date): Promise<number>;
  /** The room's find about this asset or source, whoever posted it. */
  existing(
    lock: RoomLock,
    link: { readonly kind: 'content'; readonly assetId: string } | { readonly kind: 'source'; readonly url: string },
  ): Promise<string | undefined>;
  /**
   * A post that people may vote on: a find of this room whose first message is shown Its author is the member who wrote it, or
   * none for a resident's find.
   */
  votable(lock: RoomLock, discussionId: string): Promise<{ readonly authorAccountId: string | null } | undefined>;
  /** Records or takes back this member's vote on a post. One per member per post; the same value again changes nothing. */
  setVote(lock: RoomLock, discussionId: string, accountId: string, voted: boolean, now: Date): Promise<void>;
  /** The votes a post has now. */
  votesOf(lock: RoomLock, discussionId: string): Promise<number>;
  /** A post's votes and whether this member voted, for the post's own page. */
  voteView(
    lock: RoomLock,
    discussionId: string,
    accountId: string,
  ): Promise<{ readonly votes: number; readonly voted: boolean }>;
  /** Deletes the member's votes in this room (leaving, removal). What they posted stays. */
  forgetMember(lock: RoomLock, accountId: string): Promise<void>;
}

/** Everything the room use cases need. Built once by the composition root; nothing here is global. */
/** One message of a room that people have reported, as its moderators may see it: why, how many times and when. */
export interface RoomReportRow {
  readonly messageId: string;
  readonly categories: readonly string[];
  /** How many different people reported it. */
  readonly count: number;
  readonly lastReportedAt: Date;
}

/**
 * Port: the reports on messages of one room, newest first (D-055). It leaves out every report about the
 * asking account's own words and never carries who reported, a note or the author. Who may ask is the
 * Rooms module's check. Feedback implements it.
 */
export type ReadRoomReports = (
  scope: PersonalScopeTx,
  query: { readonly roomId: string; readonly excludingAccountId: string; readonly limit: number },
) => Promise<readonly RoomReportRow[]>;

/** The settings of a world that decide how much its residents speak. */
export interface ResidentSettings {
  readonly allowance: AllowanceRates;
  readonly scene: SceneSettings;
}

export interface RoomPorts {
  /** The topic catalogue (D-419): a room's topic meaning, its label and the planets of a system. */
  readonly catalogue: Catalogue;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  /**
   * The caller's own account and one other's, both held in share mode, for the friend request that follows joining by a link (to the
   * person who made it). It opens a transaction of its own: a transaction holds one shared row, and the room is the one the join holds.
   */
  readonly fencePair: FenceAccountPair;
  /** Whether the person's recording is on, for the commands whose result the server stores as a play result (D-083). */
  readonly fenceRecording: FencePersonalRecording;
  readonly rooms: RoomStore;
  /** The invite links of private rooms (migration 0144). */
  readonly links: LinkStore;
  readonly discussions: DiscussionStore;
  readonly presence: PresenceStore;
  readonly ai: AiStore;
  readonly cast: CastStore;
  readonly positions: PositionStore;
  readonly channels: ChannelStore;
  readonly summaries: SummaryStore;
  readonly sky: SkyStore;
  readonly debates: DebateStore;
  /** The rows of Watch together (migration 0094). */
  readonly watches: WatchStore;
  /** The residents' feed and the room's memory, as a member reads and a moderator changes them (migration 0091). */
  readonly feed: FeedReadStore;
  /** A member's posts to the Feed and the votes on posts (migration 0098). */
  readonly posts: PostStore;
  /** The notice state of the questions left for people (migration 0089). */
  readonly questions: QuestionStore;
  /** The requests for a Reel and the cards the queue posts (migration 0152). */
  readonly reels: ReelStore;
  readonly people: PersonLookup;
  readonly friends: FriendLookup;
  readonly blocked: BlockedLookup;
  /** Which of some accounts blocked the caller: only ever used to leave a notice out. */
  readonly blockers: BlockersLookup;
  /** Leaves in-app notices inside the caller's transaction, and counts a person's unread mentions by room. */
  readonly notices: Notices;
  readonly readContent: ReadContent;
  /** The library Reels under a topic, for Watch together (v3 R-10). */
  readonly readReels: ReadLibraryReels;
  /** Whether a Reel can be made of a library Scroll, and the Reel the library already holds of it ("Make it a Reel", #966). */
  readonly readReelForScroll: ReadReelForScroll;
  /**
   * What "Make it a Reel" allows in this world: whether cutroom-v2 stands behind the queue (`enabled`) and the three limits of a UTC day.
   * A world that is not enabled can still post a Reel the library already holds.
   */
  readonly reelSettings: { readonly enabled: boolean } & ReelCaps;
  readonly readSequence: ReadContentSequence;
  readonly readVisited: ReadVisitedAssets;
  /** Reports on the room's messages, for its moderators (D-055). */
  readonly readReports: ReadRoomReports;
  readonly validateSnippet: ValidateSnippetAnchor;
  readonly resolveSnippet: ResolveSnippetAnchor;
  /** The caller's own map, to place stations beside the systems it holds. */
  readonly readGeography: ReadGeographySceneInput;
  newId(): string;
  /** A UUID derived from a name: the same name is the same ID, so a redelivered job names the same model runs again. */
  readonly idFor: (name: string) => string;
  hash(operation: string, input: unknown): string;
  now(): Date;
  /** Queues the contribution job in the caller's open transaction. */
  enqueueContribution(scope: PersonalScopeTx, turnId: string): Promise<void>;
  /**
   * Whether residents may speak unprompted in this world (D-162). Off, a message schedules nothing, so a world that
   * leaves residents off queues no job.
   */
  readonly residentsEnabled: boolean;
  /** What the residents of a room may spend unprompted, and when a scene may begin (`KS_ROOMS_RESIDENT_TURNS_*`, `KS_ROOMS_SCENE_*`). */
  readonly residentSettings: ResidentSettings;
  /** The most stars a room earns on one UTC day (D-174); the same in every process of a world. */
  readonly starsPerDay: number;
  /** What a private room allows in this world: most members and most rooms one person makes (`KS_ROOMS_PRIVATE_*`). */
  readonly privateRooms: { readonly maxMembers: number; readonly perMaker: number };
  /** How many days a link works from the day it is made (`KS_ROOMS_INVITE_LINK_DAYS`). */
  readonly inviteLinkDays: number;
  /** The secret of an invite link and its hash: made by code, shown once, and only the hash is kept. */
  readonly linkSecrets: {
    /** A new secret: `ksri_` and 32 random bytes in base64url. */
    mint(): string;
    /** The SHA-256 of a secret, in hex. */
    digest(secret: string): string;
  };
  /** Opens a friend request from the caller to the person behind a fenced pair, when Social's rules allow it, and says nothing otherwise. */
  readonly requestFriendship: RequestFriendshipIfAllowed;
  /** Where a use case records what went wrong after its own work had committed. It carries no person, room or word. */
  readonly logEvent: LogEvent;
  /** Queues the job that deletes a deleted room's rows, in the caller's open transaction. One job for one room. */
  enqueuePurgeRoom(scope: PersonalScopeTx, job: PurgeRoomJob): Promise<void>;
  /** Queues the check that decides whether a resident answers a message, to run at `startAfter`. */
  enqueueCastDue(scope: PersonalScopeTx, job: CastDueJob, startAfter: Date): Promise<void>;
  /** Queues the model call of an allowed unprompted turn, now or at `startAfter`. */
  enqueueCastPass(scope: PersonalScopeTx, job: CastPassJob, startAfter?: Date): Promise<void>;
  /** Queues the look at whether a scene or a greeting begins in a room where someone is, once for each room and slot of two minutes. */
  enqueueSceneDue(scope: PersonalScopeTx, job: SceneDueJob): Promise<void>;
  /** Queues the planning call of a scene, or one line of it, now or at `startAfter`. */
  enqueueScenePass(scope: PersonalScopeTx, job: ScenePassJob, startAfter?: Date): Promise<void>;
  /** Queues the model call that writes one window's "while you were away", in the caller's open transaction. */
  enqueueSummary(scope: PersonalScopeTx, job: SummariseJob): Promise<void>;
  /** Queues a turn of the Reel queue's feed in the caller's open transaction, once for each minute, so a new ask is looked at at once. */
  enqueueReelFeed(scope: PersonalScopeTx, now: Date): Promise<void>;
}
