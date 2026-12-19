import type {
  LibraryReelLimits,
  LibraryReelOutcome,
  ReelFollowOutcome,
  ReelOpenFollow,
  ReelOrderOutcome,
} from '../../content/public.js';
import type { ReelRequestState } from '../domain/reels.js';

/** An exact revision of a library asset, as a request names a Scroll and a Reel. */
export interface ReelAsset {
  readonly assetId: string;
  readonly assetRevision: number;
}

export interface NewReelRequest {
  readonly requestId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly messageId: string;
  readonly accountId: string;
  readonly scroll: ReelAsset;
  readonly recipeKey: string;
  /** `making` for a request that joins one the engine already holds. */
  readonly state: 'queued' | 'making';
  readonly joined: boolean;
  readonly attemptId: string | null;
  /** The UTC day, `YYYY-MM-DD`: what the limits count by. */
  readonly day: string;
  readonly now: Date;
}

/** What a card in a discussion says about the request for the Scroll it shows, and how many other Reels are in front of it. */
export interface ReelRequestView {
  readonly state: ReelRequestState;
  readonly reel: ReelAsset | null;
  /** For a queued request: the other recipes live in the world that were asked for earlier (the one being made counts). */
  readonly ahead: number;
}

/** A card the queue posts into a discussion: the Reel, or "could not make this one" (migration 0152). */
export type NewReelCard =
  | { readonly kind: 'ready'; readonly reel: ReelAsset; readonly askedBy: string | null }
  | {
      readonly kind: 'failed';
      readonly scroll: ReelAsset;
      readonly askedBy: string | null;
      /** Whether the engine had run and finished its job: "It didn't pass its check", not "Nothing was used up". */
      readonly engineRan: boolean;
    };

/** One recipe that has a live request, as the feed reads it: who is waiting, since when and which attempt holds it. A request whose room was deleted while its attempt was open is still one: it settles to no card. */
export interface LiveReel {
  readonly recipeKey: string;
  readonly state: 'queued' | 'making';
  readonly attemptId: string | null;
  /** When the oldest request of the recipe was made while queued, and when it began being made once it is. */
  readonly since: Date;
}

/**
 * How each live request of a recipe ended, for the rows that posted a card. `delivered` counts the cards posted (a room that was
 * deleted, or a discussion that is gone, gets none).
 */
export interface Settled {
  readonly requests: number;
  readonly cards: number;
}

/**
 * What the worker's feed reads and writes of the queue: every statement is its own short transaction and none holds a lock while the engine is
 * called. A change names the state it starts from, so a late, repeated or racing run changes nothing twice, and each request gets its
 * card in the transaction that settles it.
 */
export interface ReelFeedStore {
  /** The recipes that have a live request, oldest first. */
  live(): Promise<readonly LiveReel[]>;
  /** `queued` requests of the recipe move to `making` with this attempt. Returns how many moved. */
  markMaking(recipeKey: string, attemptId: string, now: Date): Promise<number>;
  /** Every live request of the recipe is ready with this Reel, each with its card. */
  settleReady(recipeKey: string, reel: ReelAsset, now: Date): Promise<Settled>;
  /**
   * Every live request of the recipe ends in `state` (`failed` or `refused`), each with a failure card. `engineRan` is whether cutroom-v2
   * had run and finished its job: such a failure still counts against the limits, and its card says so.
   */
  settleFailed(
    recipeKey: string,
    state: 'failed' | 'refused',
    code: string,
    engineRan: boolean,
    now: Date,
  ): Promise<Settled>;
}

/** What the feed asks of cutroom-v2: the closed port of Content, or none where the world has no engine. */
export interface ReelEngine {
  order(recipeKey: string): Promise<ReelOrderOutcome>;
  follow(attemptId: string): Promise<ReelFollowOutcome>;
  /** Looks at whatever attempt the ledger holds in flight, whoever ordered it. */
  followOpen(): Promise<ReelOpenFollow>;
}

/**
 * What the feed asks of Content to give a Scroll that has no Reel one, when no room asked (#1063, D-517): the library's own ordering, under
 * the limits the turn passes. Content reads its own tables; Rooms reads none of them. Costs only reads unless it answers `ordered`.
 */
export interface LibraryReels {
  orderNext(limits: LibraryReelLimits): Promise<LibraryReelOutcome>;
}
