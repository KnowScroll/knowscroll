import type { CutroomV2Job, CutroomV2Result } from '../../domain/cutroom-v2/result.js';
import type { MeasuredMedia } from '../../domain/cutroom-v2/check.js';
import type { ReelProvenanceV2 } from '../../domain/cutroom-v2/provenance.js';

/** The states of one request to cutroom-v2. `dispatched` means "may have been sent". */
export type AttemptState = 'reserved' | 'dispatched' | 'accepted' | 'refused' | 'unknown' | 'written_off';

/** What a Reel binds of its recipe: the unit and the planet it lives in, and the facets its coverage may bind (as `admitReelCoverage` reads them). */
export interface RecipeFacts {
  readonly assetId: string;
  readonly explanationUnitId: string;
  readonly topicId: string;
  readonly facetId: string;
  readonly supportingFacetId?: string | undefined;
}

export interface SuppliedFact {
  readonly id: string;
  readonly text: string;
}

/** The business run: one twin Scroll revision (or a fixture), factual or research. It freezes what was sent. */
export interface OrderRecord {
  readonly id: string;
  readonly recipeKey: string;
  readonly twin: { readonly assetId: string; readonly revision: number } | null;
  readonly explanationUnitId: string;
  readonly topicId: string;
  readonly research: boolean;
  readonly facts: readonly SuppliedFact[];
  readonly requestText: string;
  readonly fixture: boolean;
}
export type NewOrder = Omit<OrderRecord, 'id'>;

/** The copied file as recorded: a `content.media_objects` row. */
export interface MediaRecord {
  readonly mediaId: string;
  readonly key: string;
  readonly sha256: string;
  readonly size: number;
  readonly probe: MeasuredMedia & { readonly v: 1; readonly audioHz: number; readonly channels: number };
}

export interface AttemptRecord {
  readonly id: string;
  readonly orderId: string;
  readonly take: number;
  readonly origin: 'sent' | 'adopted';
  readonly requestId: string;
  /** The exact bytes of the POST, stored before it was sent (D-473). */
  readonly requestUtf8: string;
  readonly state: AttemptState;
  /** How long ago the dispatch was recorded, by the database's clock; null before it was. */
  readonly dispatchedAgeMs: number | null;
  readonly outcomeCode: string | null;
  readonly jobId: string | null;
  /** How the job ended, once it has. */
  readonly jobStatus: 'done' | 'failed' | null;
  /** The result as it came; null for a failed job or one whose result could not be read. */
  readonly result: CutroomV2Result | null;
  readonly approved: boolean | null;
  readonly costUsd: number | null;
  readonly media: MediaRecord | null;
  readonly asset: { readonly assetId: string; readonly revision: number } | null;
  readonly coverageCode: string | null;
  readonly publishCode: string | null;
  readonly fixture: boolean;
  readonly finishedAt: Date | null;
}

export interface NewAttempt {
  readonly orderId: string;
  readonly requestId: string;
  readonly requestUtf8: string;
  /**
   * The take the caller's guard saw as next (`latest take + 1`). The table's unique (order, take) then refuses a second operator who
   * saw the same state: one intent, one attempt. Left out, the next free take is used (fixtures and tests only).
   */
  readonly take?: number;
}

export interface FinishFacts {
  readonly status: 'done' | 'failed';
  /** The raw result and its parse; absent for a job that left none. */
  readonly result?: { readonly value: CutroomV2Result; readonly sha256: string };
  /** Why a finished job has no result or cost on record. */
  readonly code?: string;
}

/** One step forward of an attempt. Each step names the state it starts from, so a repeated or racing command changes nothing twice. */
export type AttemptMove =
  | { readonly kind: 'dispatching' }
  | { readonly kind: 'accepted'; readonly jobId: string }
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'unknown'; readonly code: string }
  | { readonly kind: 'written_off'; readonly reason: string };

/**
 * The world's record of what it asked cutroom-v2 for. Every method is one short statement or transaction;
 * nothing here calls cutroom-v2, copies a file or runs ffprobe.
 */
export interface CutroomV2Ledger {
  /**
   * The order of this twin revision and kind, created once. A second call returns the stored one, whatever the new facts say.
   * A research order's unit is `cutroom-v2-research-<order id>`, whatever `explanationUnitId` says.
   */
  ensureOrder(order: NewOrder): Promise<OrderRecord>;
  readOrder(orderId: string): Promise<OrderRecord | undefined>;
  /** Records a new attempt as the next take. `undefined` when the request id already exists. */
  reserve(attempt: NewAttempt): Promise<AttemptRecord | undefined>;
  /** An adopted test cut (fixture only): accepted at once, its job id known. `undefined` when the request id exists. */
  adopt(attempt: NewAttempt & { readonly jobId: string }): Promise<AttemptRecord | undefined>;
  advance(attemptId: string, move: AttemptMove): Promise<AttemptRecord | undefined>;
  /**
   * `reserved -> dispatched`. `'busy'` when another sent attempt of the world is already dispatched, unknown or running: the database allows one
   * (D-473), so two operators ordering at once cannot both send. `undefined` when the attempt was not `reserved`.
   */
  dispatch(attemptId: string): Promise<AttemptRecord | 'busy' | undefined>;
  /** Records how the job ended, once; the stored attempt when it already had. Cost is written here and nowhere else. */
  finish(attemptId: string, facts: FinishFacts): Promise<AttemptRecord | undefined>;
  /** Records the copied file (a media object, inserted if new) once. */
  recordMedia(attemptId: string, media: Omit<MediaRecord, 'mediaId'>): Promise<AttemptRecord | undefined>;
  /** Why the last try to publish did not: a hold (to retry) or a refusal (final). Cleared by nothing; a later publish replaces it. */
  recordPublishCode(attemptId: string, code: string): Promise<void>;
  readAttempt(attemptId: string): Promise<AttemptRecord | undefined>;
  /** The attempt adopted for a job, if any. */
  adoptedFor(jobId: string): Promise<AttemptRecord | undefined>;
  /** The newest take of an order. */
  latestOfOrder(orderId: string): Promise<AttemptRecord | undefined>;
  /** An attempt of this world that may still be running at cutroom-v2 (dispatched, unknown, or accepted with no end recorded), other than `except`. */
  inFlight(except?: string): Promise<AttemptRecord | undefined>;
  /** The newest take of the newest order of a recipe. */
  latestOfRecipe(recipeKey: string): Promise<AttemptRecord | undefined>;
  list(): Promise<readonly { readonly order: OrderRecord; readonly attempts: readonly AttemptRecord[] }[]>;
  /** How many attempts of this world were sent (reserved for a send) on the UTC day `YYYY-MM-DD`, whichever their recipe and whatever came of them. */
  attemptsSentOn(day: string): Promise<number>;
  /**
   * The cost in US dollars of every attempt of this world, test cuts and failed jobs included: its recorded cost, or, for an attempt whose
   * engine ran and that has none, `UNREPORTED_REEL_COST_USD`.
   */
  totalCostUsd(): Promise<number>;
  /**
   * The newest `count` requests this world sent (never an adopted test cut) whose engine ran or that the engine turned away, newest first: when
   * each ended (or was turned away) and whether a Reel was published.
   */
  lastRan(count: number): Promise<readonly { readonly finishedAt: Date; readonly published: boolean }[]>;
}

/** What an answer of cutroom-v2 can be to a read: found, not there, or not reachable (nothing is known). */
export type Lookup<T> =
  { readonly kind: 'found'; readonly value: T } | { readonly kind: 'absent' } | { readonly kind: 'unreachable' };

/** Bytes that are read once. `close` releases the connection behind them and is safe to call twice, also before any byte was read. */
export interface ByteSource {
  readonly bytes: AsyncIterable<Uint8Array>;
  close(): void;
}

/** What cutroom-v2 said to a POST: a job (new or the one already made for this request id), a refusal, or nothing usable. */
export type PostAnswer =
  | { readonly kind: 'accepted'; readonly jobId: string }
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'unknown' };

export interface CutroomV2Client {
  health(): Promise<boolean>;
  /** Sends these exact bytes as `POST /reels`, once, with no retry. Anything but a clear answer is `unknown`. */
  order(bytes: string): Promise<PostAnswer>;
  byRequest(requestId: string): Promise<Lookup<CutroomV2Job>>;
  job(jobId: string): Promise<Lookup<CutroomV2Job>>;
  /** The raw answer, to hold and hash exactly as it came; `absent` while the job has no result. */
  result(jobId: string): Promise<Lookup<{ readonly body: string }>>;
  /** The selected cut as bytes; the caller owns the source and must close it. */
  openMp4(jobId: string): Promise<Lookup<ByteSource>>;
}

export type InstallResult =
  | { readonly kind: 'installed'; readonly media: Omit<MediaRecord, 'mediaId'> }
  /** The file will never do: the codes say why. Nothing was kept. */
  | { readonly kind: 'refused'; readonly codes: readonly string[] }
  /** The file could not be read now (a broken stream, a full disk). Try again later. */
  | { readonly kind: 'unreadable'; readonly code: string };

export interface CutroomV2Media {
  /**
   * Streams into this world's media store, hashing as it goes. `checkBytes` holds the size and hash against the result before
   * ffprobe reads the file, `checkProfile` the probed profile after it; the file is installed under its hash only when both
   * give no finding. No database is touched. The source is closed whatever happens.
   */
  install(
    source: ByteSource,
    checks: {
      readonly checkBytes: (copied: { readonly sha256: string; readonly size: number }) => readonly string[];
      readonly checkProfile: (probe: MeasuredMedia) => readonly string[];
    },
  ): Promise<InstallResult>;
}

/** The twin Scroll as the world serves it now. */
export interface TwinNow {
  readonly assetId: string;
  readonly revision: number;
  readonly explanationUnitId: string;
  readonly title: string;
  readonly dek: string;
  readonly claims: readonly { readonly claimId: string; readonly statement: string; readonly truthState: string }[];
}

export interface PublishReel {
  readonly attemptId: string;
  readonly order: OrderRecord;
  readonly attempt: AttemptRecord;
  readonly result: CutroomV2Result;
  readonly media: MediaRecord;
  readonly provenance: ReelProvenanceV2;
  readonly recipe: RecipeFacts | undefined;
}

export type PublishResult =
  | {
      readonly kind: 'published';
      readonly assetId: string;
      readonly revision: number;
      readonly created: boolean;
      readonly coverage?: string;
    }
  | { readonly kind: 'held' | 'refused'; readonly code: string };

export interface CutroomV2Publisher {
  /** One short transaction: the media is already installed and nothing is awaited inside it. */
  publish(reel: PublishReel): Promise<PublishResult>;
}

/** Where the world's own facts come from: the recipe and the twin Scroll. */
export interface CutroomV2World {
  recipeOf(key: string): Promise<RecipeFacts | undefined>;
  /** The Scroll's current revision when it is admitted, served (not held at the review gate) and a factual document v3. */
  twinOf(assetId: string): Promise<TwinNow | undefined>;
  /**
   * The recipes a Reel may be ordered for without anyone asking (#1063, D-517), oldest admitted Scroll first. A recipe is listed when it is
   * not retired, its Scroll is admitted, served (not held at the review gate) and a factual document v3 at its current revision, the
   * recipe's explanation unit has no admitted Reel (an old Cutroom one counts), and fewer than `takes` of its attempts ran the engine or
   * were turned away by it. A unit is listed once, under its first recipe.
   */
  libraryCandidates(takes: number): Promise<readonly string[]>;
  /** `true` when this database may hold fixtures (named `ks_it_*` or `knowscroll_fixture_*`). */
  fixtureDatabase(): Promise<boolean>;
}

export interface CutroomV2Ports {
  readonly world: string;
  readonly ledger: CutroomV2Ledger;
  readonly client: CutroomV2Client;
  readonly media: CutroomV2Media;
  readonly publisher: CutroomV2Publisher;
  readonly worldFacts: CutroomV2World;
  readonly sha256: (text: string) => string;
  readonly newId: () => string;
  /**
   * `KS_REELS_PUBLISH_UNAPPROVED` (D-517): a playable cut is published whatever the engine's verdict was. Follow, import and publish all
   * read it through `findingsOf`, so they agree. The verdict is still recorded as it came.
   */
  readonly publishUnapproved: boolean;
  /** A dispatch younger than this may be an order still being sent; `follow` leaves it alone. The POST timeout plus a margin. */
  readonly dispatchGraceMs: number;
  /** Records a catalogued event after the effect committed. */
  readonly emit: (event: 'job_finished', fields: JobFinished) => void;
}

export interface JobFinished {
  readonly attemptId: string;
  readonly jobId: string;
  readonly status: 'done' | 'failed';
  readonly approved: boolean | null;
  readonly costUsd: number | null;
}
