import type { MessageReactionKind } from '@knowscroll/contracts';
import type { SentSnippetAnchor, StoredSnippetAnchor } from '../../../content/public.js';
import type { MessageRef, ReactionKey, ResolvedMention } from '../../../messages/public.js';
import type { UnnoticedQuestion } from '../question-ports.js';
import type { ContributionKind } from '../../domain/residents/contribution.js';
import type { ResidentId } from '../../domain/residents/roles.js';
import type { MessageTrigger, SceneTrigger, SpeechTrigger } from '../../domain/residents/triggers.js';
import type { ContentRef } from './content.js';
import type { RoomLock } from './rooms.js';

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
  /** The operator hid it; the row keeps its place and number. */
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
 * A message found by ID inside one discussion, for a reply or a reaction. `removed` is true for a message the operator hid, for a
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
  /** The different reactions on this message, whoever gave them: at most twenty (D-516). */
  kindsOn(lock: RoomLock, discussionId: string, sequence: number): Promise<readonly MessageReactionKind[]>;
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
  saveSnippet(lock: RoomLock, messageId: string, anchor: SentSnippetAnchor): Promise<void>;
  snippetsOf(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, StoredSnippetAnchor>>;
  snippetOfMessage(
    lock: RoomLock,
    discussionId: string,
    messageId: string,
  ): Promise<{ readonly target: ContentRef; readonly anchor: StoredSnippetAnchor } | undefined>;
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
