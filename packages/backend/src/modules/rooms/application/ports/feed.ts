import type { ResidentId } from '../../domain/residents/roles.js';
import type { FindQuery, FindRow, MemoryStaleCause, MemoryView, ResidentFacts } from '../residents/feed-ports.js';
import type { RoomLock } from './rooms.js';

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
