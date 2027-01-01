import type {
  Catalogue,
  ReadContentSequence,
  ReadLibraryReels,
  ReadReelForScroll,
  ResolveSnippetAnchor,
  ValidateSnippetAnchor,
  ReadShareableContent,
} from '../../../content/public.js';
import type { ReadVisitedAssets } from '../../../experience/public.js';
import type { ReadGeographySceneInput } from '../../../geography/public.js';
import type {
  FenceAccountPair,
  FenceOwnAccount,
  FencePersonalRecording,
  PersonalScopeTx,
  WithPersonalScope,
} from '../../../identity/public.js';
import type { Notices } from '../../../notices/public.js';
import type { RequestFriendshipIfAllowed } from '../../../social/public.js';
import type { LogEvent } from '../../../../infrastructure/observability/index.js';
import type { ReelCaps } from '../../domain/reels.js';
import type { CastDueJob, CastPassJob, PurgeRoomJob, SceneDueJob, ScenePassJob, SummariseJob } from '../../events.js';
import type { LinkStore, RoomStore } from './rooms.js';
import type { DiscussionStore, QuestionStore } from './discussions.js';
import type { PresenceStore, ChannelStore, PositionStore, SummaryStore } from './presence-and-catch-up.js';
import type { AiStore, CastStore, ResidentSettings } from './ai-and-cast.js';
import type { SkyStore, DebateStore } from './sky-and-debates.js';
import type { WatchStore } from './watch.js';
import type { ReelStore } from './reels.js';
import type { FeedReadStore, PostStore } from './feed.js';
import type { PersonLookup, BlockedLookup, BlockersLookup, FriendLookup } from './people.js';

/** Everything the room use cases need. Built once by the composition root; nothing here is global. */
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
  /** The residents' feed and the room's memory, as a member reads them (migration 0091). */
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
  readonly readContent: ReadShareableContent;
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
  readonly validateSnippet: ValidateSnippetAnchor;
  readonly resolveSnippet: ResolveSnippetAnchor;
  /** Whether the caller has a feature Rooms shows something of (feature control, D-522). Only the API's reads ask. */
  readonly hasFeature: (scope: PersonalScopeTx, feature: 'reels' | 'universe') => Promise<boolean>;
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
