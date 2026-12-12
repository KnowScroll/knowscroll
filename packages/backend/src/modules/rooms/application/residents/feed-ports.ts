import type { ProductionScopeTx } from '../../../../reasoning/public.js';
import type { CastMember } from '../../domain/residents/cast.js';
import type { ResidentId } from '../../domain/residents/roles.js';
import type { FeedCap, FeedCounts, ReplyGroup } from '../../domain/residents/feed.js';
import type { RoomStatus } from '../../domain/membership.js';
import type { ContentRef } from '../../../content/public.js';

/**
 * What the heartbeat of residents needs from storage (v3 R-8, D-248). A feed pass is the room's own work: no person asked
 * for it and none is its actor, so it runs under the nonpersonal `rooms` reasoning scope, never a personal one. Every method
 * that takes a scope runs inside that scope's transaction (the one that also holds the harness's room root), so a decision,
 * its ledger row and a post commit together. No method reads a person: a member is only ever a count of listeners, a flag that
 * says whose words are left out, or text read after that flag was applied.
 */

/** A room the heartbeat may look at: where it is in the library. */
export interface FeedRoomRef {
  readonly roomId: string;
  readonly slug: string;
  readonly topic: { readonly kind: 'system' | 'planet'; readonly id: string };
}

/** The locked room, as a pass reads it. */
export interface FeedRoom extends FeedRoomRef {
  readonly name: string;
  readonly status: RoomStatus;
  readonly cast: readonly CastMember[];
  /** Current members whose AI level is not Off. */
  readonly listeners: number;
  /** People present for residents at the time the room was locked: a fresh 60-second lease, a current member, AI level not Off. */
  readonly present: number;
}

/** Who writes a find and signs it: one of the room's residents. */
export type FindAuthor = { readonly kind: 'resident'; readonly residentId: ResidentId };

/** A find or a refresh of the memory, as the ledger holds it. */
export interface FeedTurn {
  readonly turnId: string;
  readonly kind: 'feed_find' | 'memory_refresh';
  readonly author: FindAuthor;
  readonly state: 'queued' | 'completed' | 'declined' | 'failed' | 'refused';
  /** The asset a find is about; none for a refresh. */
  readonly asset: ContentRef | undefined;
  readonly createdAt: Date;
}

/** What a stored AI turn records of the call that made it. */
export interface FeedProvenance {
  readonly roleVersion: string;
  readonly promptVersion: string;
  readonly model: string;
  readonly attemptId: string | undefined;
}

export interface NewFeedTurn {
  readonly turnId: string;
  readonly roomId: string;
  readonly kind: 'feed_find' | 'memory_refresh';
  readonly author: FindAuthor;
  readonly asset: ContentRef | undefined;
  readonly decision: { readonly kind: 'allowed' } | { readonly kind: 'refused'; readonly cap: FeedCap };
  readonly counts: FeedCounts;
  readonly now: Date;
}

/** How a queued turn ended. A turn that reached the provider stays counted: `dispatched` is only ever raised. */
export type FeedTurnOutcome =
  | {
      readonly state: 'declined' | 'failed';
      readonly at: Date;
      readonly dispatched: boolean;
      /** Why a turn that was paid for was not posted (`nobody_here_at_post`); kept on the turn. */
      readonly dropped?: 'nobody_here_at_post';
    }
  | { readonly state: 'completed'; readonly at: Date; readonly provenance: FeedProvenance };

/** The find to post: a discussion rooted at the asset, with the resident's note as its first message. */
export interface NewFind {
  readonly turnId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly messageId: string;
  readonly author: FindAuthor;
  readonly asset: ContentRef;
  readonly title: string;
  readonly note: string;
  readonly at: Date;
  readonly provenance: FeedProvenance;
}

/** The memory a room has, as a pass reads it. */
export interface MemoryRow {
  readonly state: 'ready' | 'stale';
  readonly body: string | null;
  readonly coversThrough: Date | undefined;
}

/** One retained message a memory may read: its words, who wrote it (never shown) and when. */
export interface MemoryMessage {
  readonly messageId: string;
  readonly accountId: string;
  readonly text: string;
  readonly recordedAt: Date;
}

export interface NewMemory {
  readonly roomId: string;
  readonly turnId: string;
  readonly body: string;
  readonly coversFrom: Date;
  readonly coversThrough: Date;
  readonly messagesRead: number;
  readonly at: Date;
}

export interface FeedStore {
  // --- Reads on the pool: the cheap look before any transaction ---------------------------------

  /**
   * Open rooms with a resident and at least one person present for residents at `now` (a fresh 60-second lease, a current member whose
   * AI level is not Off), in a stable order. A room nobody a resident may speak to has open is never looked at.
   */
  roomsToLook(limit: number, now: Date): Promise<readonly FeedRoomRef[]>;
  /** A room by its slug, for an operator who names it. */
  roomBySlug(slug: string): Promise<FeedRoomRef | undefined>;
  /**
   * Which of these assets the room has already seen, itself or in its twin: a find about it, a find turn that was made or is
   * being made, or a card of it a member shared, for the asset or for any asset of the same explanation (a Reel and the Scroll
   * made from one explanation are one find, not two).
   */
  seenAmong(roomId: string, assetIds: readonly string[]): Promise<ReadonlySet<string>>;

  // --- In the room scope's transaction ------------------------------------------------------------

  /**
   * Locks the room's row FOR UPDATE, so every count below is exact, and reads it with its cast, its listeners and who is present for
   * residents at `now`. A function is called once the lock is held, so a long wait for it never leaves a lease tested against the time
   * the wait began.
   */
  lockRoom(scope: ProductionScopeTx, roomId: string, now: Date | (() => Date)): Promise<FeedRoom | undefined>;
  /** Ends the room's queued finds and refreshes created before `before`: their job is gone. They stay counted. */
  lapseLost(scope: ProductionScopeTx, roomId: string, before: Date, at: Date): Promise<void>;
  turn(scope: ProductionScopeTx, turnId: string): Promise<FeedTurn | undefined>;
  /**
   * When each resident last had a find counted in the room, the counts the caps compare, whether residents wait for a person after a
   * scene, and whether the room scope has spent its day, at `now`.
   */
  feedFacts(
    scope: ProductionScopeTx,
    roomId: string,
    now: Date,
  ): Promise<{
    readonly lastFindAt: Readonly<Partial<Record<ResidentId, Date>>>;
    readonly counts: FeedCounts;
    readonly afterScene: boolean;
    readonly scopeSpent: boolean;
  }>;
  /** Whether the room has seen this asset, read under the lock. */
  seen(scope: ProductionScopeTx, roomId: string, assetId: string): Promise<boolean>;
  /** Writes the turn's ledger row; false when the turn already exists (the same look ran before). */
  insertTurn(scope: ProductionScopeTx, turn: NewFeedTurn): Promise<boolean>;
  settleTurn(scope: ProductionScopeTx, turnId: string, outcome: FeedTurnOutcome): Promise<void>;
  /** Makes the find's discussion and note, settles its turn as completed and announces the room, in this transaction. */
  postFind(scope: ProductionScopeTx, find: NewFind): Promise<void>;

  /** Notes that the room reasoning scope ran out of budget today (idempotent): residents rest until the day is over. */
  noteScopeSpent(scope: ProductionScopeTx, now: Date): Promise<void>;

  /** The room's memory row, if it has one. */
  memory(scope: ProductionScopeTx, roomId: string): Promise<MemoryRow | undefined>;
  /**
   * The newest `limit` retained messages of members: shown (not removed, not a deleted account's), plain text, by a member who
   * does not keep theirs out, in every discussion of the room, oldest first. No topic title, no card, no resident's words.
   */
  memoryWindow(scope: ProductionScopeTx, roomId: string, limit: number): Promise<readonly MemoryMessage[]>;
  /**
   * How many of these messages are still retained and readable now: they are what a refresh read, checked again before its
   * words are stored. The messages and their authors' member rows are locked shared while they are counted, so a removal,
   * a keep-out or a deletion in flight is waited for and its committed result is what is counted.
   */
  stillReadable(scope: ProductionScopeTx, roomId: string, messageIds: readonly string[]): Promise<number>;
  /**
   * The display names and handles of the room's members, current and past: the words a memory may not contain. Read for
   * that check only; they never reach a model.
   */
  memberNames(scope: ProductionScopeTx, roomId: string): Promise<readonly string[]>;
  /** When the room's last refresh that made a call and wrote nothing ended, if one did lately. */
  lastUnwrittenRefreshAt(scope: ProductionScopeTx, roomId: string, since: Date): Promise<Date | undefined>;
  /** Stores the derived text, replacing what stood. */
  storeMemory(scope: ProductionScopeTx, memory: NewMemory): Promise<void>;
}

// --- What a member's own use cases need, inside the personal scope and the room's lock ----------------------

/** Who wrote a post as the feed lists it: a resident or a member (v3 R-8b). */
export type PostAuthor = FindAuthor | { readonly kind: 'person'; readonly accountId: string };

/**
 * One post as the feed lists it: the discussion, who posted, what it is about, the words and what people's votes made of it. A
 * resident's find always has an asset; a person's post has an asset or a source, and a headline of its own.
 */
export interface FindRow {
  readonly discussionId: string;
  readonly author: PostAuthor;
  /** The library asset it is about; none for a person's post that cites a source. */
  readonly asset: ContentRef | undefined;
  /** The address a person's post cites; none for every other post. */
  readonly source: string | undefined;
  /** The discussion's title: a person's own headline, or the asset's title for a find. */
  readonly title: string;
  readonly postedAt: Date;
  /** The note or the words; none when a moderator removed them or their account is gone, and then the post is not listed. */
  readonly note: string | null;
  /** The messages after the first, grouped by who signed them: what a reader is shown of them depends on the reader. */
  readonly replies: readonly ReplyGroup[];
  /** People's votes. A count only: nothing here says who. */
  readonly votes: number;
  /** Whether the reader voted. */
  readonly votedByReader: boolean;
}

/** What the feed read asks of storage: which posts, in what order, from what window, and whose votes to mark as the reader's. */
export interface FindQuery {
  readonly sort: 'hot' | 'new' | 'top';
  /** Only for `top`: the posts made at or after this time. */
  readonly since: Date | undefined;
  readonly limit: number;
  readonly readerAccountId: string;
  /** `people`: only members' posts (a reader whose AI is Off); `agents`: only residents' finds; `all`: every post. */
  readonly by: 'all' | 'people' | 'agents';
}

/** One resident's facts for its profile, read from the room's rows and ledger (v3 R-8b, D-277). */
export interface ResidentFacts {
  /** When the room it lives in was made. */
  readonly roomSince: Date;
  /** The last time it spoke in this room: its newest completed turn. */
  readonly lastAt: Date | undefined;
  /** When it last had a find counted (the start of its rest). */
  readonly lastFindAt: Date | undefined;
  /** Its newest finds, newest first. */
  readonly recent: readonly {
    readonly discussionId: string;
    readonly messageId: string;
    readonly title: string;
    readonly postedAt: Date;
  }[];
}

export interface MemoryView {
  readonly state: 'ready' | 'stale';
  readonly body: string | null;
}

/** Why a derived memory is no longer to be trusted. */
export type MemoryStaleCause =
  /** A message recorded at this time was removed by a moderator. */
  | { readonly coveringAt: Date }
  /** Everything this account wrote is out of what AI reads now: kept out, or the account was deleted. */
  | { readonly byAccount: string };
