import type { ResidentId } from '../../domain/residents/roles.js';
import type { ChannelReadFacts, FeedReadFacts } from '../../domain/channels.js';
import type { PostAuthor } from '../residents/feed-ports.js';
import type { RoomLock } from './rooms.js';
import type { AiProvenance } from './ai-and-cast.js';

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
   * Erases the words of every ready summary that covered what was just removed: a message recorded at `coveringAt` (the
   * operator hid it), or any message `byAccount` wrote (they keep their messages out of what AI reads now). The window
   * is not written again.
   */
  markStale(lock: RoomLock, cause: { readonly coveringAt: Date } | { readonly byAccount: string }): Promise<void>;
}
