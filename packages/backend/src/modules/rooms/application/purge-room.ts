import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { PurgeRoomJob } from '../events.js';

/** Rows removed in one transaction. Small, so a purge never holds a long lock or a long statement. */
export const PURGE_BATCH_SIZE = 500;

/**
 * Every set of rows a room owns, in the order they are deleted: the rows that point at others come first, so no row is ever deleted
 * while another still points at it. Each name is one step of the store; the store holds the statement. The room's own row is the last
 * (`removeRoom`).
 */
export const PURGE_STEPS = [
  'reactions',
  'mentions',
  'useful_marks',
  'snippets',
  'post_votes',
  'discussion_reads',
  'debate_votes',
  'debates',
  'typing_holds',
  // The memory points at a turn, a turn at the message that caused it and the discussion it was in.
  'memory',
  'turns',
  // A request for a Reel points at the message it was asked about (and the Reel it made at the library, which is not the room's).
  'reel_requests',
  // A discussion started from a message points at it, and the message at the discussion it is in: that pointer is let go first.
  'origins',
  // A reply points at an earlier message of its discussion, so messages go newest first.
  'messages',
  'discussions',
  'constellation_votes',
  'constellations',
  'stars',
  'summaries',
  'read_positions',
  'presence',
  'cast',
  'looks',
  'watch_viewers',
  'watch_sessions',
  'members',
  'invitations',
  'links',
  'receipts',
] as const;
export type PurgeStep = (typeof PURGE_STEPS)[number];

/** What state a room's row is in, for deciding whether its rows may go. */
export type PurgeState = 'deleted' | 'live' | 'gone';

export interface PurgeRoomStore {
  /** Whether the room's row is there and marked deleted (`deleted`), is there and is not (`live`), or is not there (`gone`). */
  stateOf(roomId: string): Promise<PurgeState>;
  /** Deletes up to `limit` rows of one step for a room, in one short transaction, skipping rows another transaction holds. Returns how many. */
  removeBatch(roomId: string, step: PurgeStep, limit: number): Promise<number>;
  /** Deletes the room's own row, only while it is marked deleted. Fails while any row of the room remains. */
  removeRoom(roomId: string): Promise<boolean>;
}

export interface PurgeRoomPorts {
  readonly store: PurgeRoomStore;
  readonly logEvent: LogEvent;
  readonly batchSize?: number;
}

/** What one run removed. */
export type PurgeRoom = (job: PurgeRoomJob) => Promise<{ readonly removed: number }>;

/**
 * `rooms.purge-room` (worker): deletes every row of a deleted room, step by step in `PURGE_STEPS` order and in batches. It is the
 * room's data and no person's, so it acts as a system actor with no personal scope, and it names no person: the job holds the room's
 * ID alone.
 *
 * It never touches a room that is not deleted (a job for a live room, or a room that is already gone, does nothing). It is safe to run
 * twice and at the same time as itself: a batch skips rows another transaction holds, a step that finds nothing is a no-op, and the
 * room's own row goes last, only if nothing of it remains. If rows were skipped, that last step fails and the queue runs the job again.
 */
export function makePurgeRoom(ports: PurgeRoomPorts): PurgeRoom {
  const size = ports.batchSize ?? PURGE_BATCH_SIZE;
  return async ({ roomId }) => {
    if ((await ports.store.stateOf(roomId)) !== 'deleted') return { removed: 0 };
    let removed = 0;
    for (const step of PURGE_STEPS) {
      for (;;) {
        const count = await ports.store.removeBatch(roomId, step, size);
        removed += count;
        if (count < size) break;
      }
    }
    if (await ports.store.removeRoom(roomId)) removed += 1;
    if (removed > 0) ports.logEvent('rooms.room_purged', { count: removed });
    return { removed };
  };
}

/**
 * A place in the order the sweep walks the deleted rooms (the longest-deleted first): when a room was deleted, as the store wrote it
 * (it keeps the database's own precision), and the room's ID to tell rooms deleted at the same moment apart.
 */
export interface SweepMark {
  readonly deletedAt: string;
  readonly roomId: string;
}

/** Hands every deleted room that still holds rows to its purge. */
export interface SweepDeletedRoomsStore {
  /**
   * Sends one purge job for each of at most `limit` deleted rooms, in the same transaction, in the order the longest-deleted first,
   * starting after `after` and going round to the start when it runs out. Returns how many, and the last one it sent (`undefined`
   * when there was none).
   */
  handOver(
    limit: number,
    after: SweepMark | undefined,
  ): Promise<{ readonly count: number; readonly last: SweepMark | undefined }>;
}

/** What one sweep handed over. */
export type SweepDeletedRooms = () => Promise<{ readonly handedOver: number }>;

/** The most rooms one sweep hands over: a room is deleted rarely, so a backlog of this size is already a surprise. */
export const SWEEP_ROOMS_PER_RUN = 100;

/**
 * `rooms.sweep-deleted-rooms` (scheduled, worker): every deleted room still in the table gets a purge job, so a room whose job was
 * never queued (an account deletion deletes a room without one) or was lost does not wait for a person to notice. Reads and queues
 * only, and names no person.
 *
 * Each run goes on from where the last one stopped. A room that keeps failing its purge stays in the table, so a sweep that always
 * began at the start would hand over the same failing rooms for ever once there were as many as a run holds, and never reach the ones
 * deleted after them. A failing room is still tried again, when the walk comes round to it. The place is kept in this process only: a
 * restart begins again at the start, which is what the first run after a deploy would do anyway.
 */
export function makeSweepDeletedRooms(ports: {
  readonly store: SweepDeletedRoomsStore;
  readonly logEvent: LogEvent;
}): SweepDeletedRooms {
  let after: SweepMark | undefined;
  return async () => {
    const { count, last } = await ports.store.handOver(SWEEP_ROOMS_PER_RUN, after);
    after = last;
    if (count > 0) ports.logEvent('rooms.deleted_rooms_swept', { count });
    return { handedOver: count };
  };
}
