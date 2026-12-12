/**
 * What makes a row of the channel list "new", and where a read mark may go (Rooms v6). Pure rules over facts the store reads; no
 * database and no clock. The store has already left out what the reader cannot see: a message a moderator removed, a card that only
 * points at a topic, a deleted account's tombstone, the reader's own words, and (for a reader whose AI is Off) what a resident said
 * on its own. So "newest" below is the newest thing that could be new to this reader.
 */

export interface ChannelReadFacts {
  /** The newest shown message from someone else, or none. */
  readonly newest: { readonly sequence: number; readonly recordedAt: Date } | undefined;
  /** How far the reader has read, or none when they never opened the channel. */
  readonly readThrough: number | undefined;
}

/**
 * Whether a discussion holds something the reader has not seen. After a mark: a message from someone else numbered above it. With no
 * mark the reader never opened it, so it is new only for a message that came after they joined: the history before that was never
 * theirs to catch up on.
 */
export function channelIsNew(facts: ChannelReadFacts, joinedAt: Date): boolean {
  if (facts.newest === undefined) return false;
  return facts.readThrough === undefined
    ? facts.newest.recordedAt.getTime() > joinedAt.getTime()
    : facts.newest.sequence > facts.readThrough;
}

export interface FeedReadFacts {
  /** When the newest shown post, or reply under a post, from someone else came, or none. */
  readonly newestAt: Date | undefined;
  /** When the reader last looked at the Feed (the latest of their marks on its posts), or none. */
  readonly readAt: Date | undefined;
}

/**
 * Whether the Feed holds something the reader has not seen. The Feed is many discussions, one for each post, so there is no single
 * sequence to read through: it is new for a post from someone else that came after the reader last looked, or, if they never have,
 * after they joined.
 */
export function feedIsNew(facts: FeedReadFacts, joinedAt: Date): boolean {
  if (facts.newestAt === undefined) return false;
  return facts.newestAt.getTime() > (facts.readAt ?? joinedAt).getTime();
}

/**
 * Where a read mark is asked to go: to what the reader says they saw, but never past the newest message, so it cannot cover one that
 * does not exist yet. That a mark only moves forward is the store's rule (one atomic upsert that keeps the larger number), so a repeat,
 * or an older call arriving late, changes nothing.
 */
export const markTarget = (wanted: number, newest: number): number => Math.min(wanted, newest);
