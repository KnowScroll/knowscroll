import type { ReelCounts } from '../../domain/reels.js';
import type { NewReelCard, NewReelRequest, ReelRequestView } from '../reel-ports.js';
import type { RoomLock } from './rooms.js';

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
