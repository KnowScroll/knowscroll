import type { PersonalScopeTx } from '../../../identity/public.js';
import type { AllowanceRates } from '../../domain/residents/allowance.js';
import type { AnswerSupportRecord } from '../../domain/residents/answer-support.js';
import type { AskKind } from '../../domain/residents/asks.js';
import type { ContributionKind } from '../../domain/residents/contribution.js';
import type { ResidentId } from '../../domain/residents/roles.js';
import type { CapCounts, RefusalCap } from '../../domain/residents/router.js';
import type { PlannedLine, SceneSettings } from '../../domain/residents/scene.js';
import type { SceneTrigger, SpeechTrigger } from '../../domain/residents/triggers.js';
import type { RoomLock } from './rooms.js';

// --- AI turns -----------------------------------------------------------------------------

/** What set an AI turn going: a member's ask, or the reason a resident spoke on its own. */
export type TurnTrigger = 'asked' | SpeechTrigger | SceneTrigger;

export type TurnState = 'queued' | 'completed' | 'declined' | 'failed' | 'refused';

/**
 * An answer the model already gave, that passed its checks, and the room paid for, kept on its turn while posting is put off
 * for someone typing. It is posted as it is; nothing is checked or asked again.
 */
export interface HeldAnswer {
  readonly kind: ContributionKind;
  readonly text: string;
  readonly attemptId: string;
  /**
   * How the answer came out (D-301). Every answer this code holds has it, and says it cleared. A held answer without it was held
   * by a worker from before the check; it is never posted, because nothing is known about it (`cast-pass.ts`).
   */
  readonly support?: AnswerSupportRecord;
}

export interface AiTurnRow {
  readonly turnId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  /** The member who asked; none for an unprompted turn, and none once the asker's account is deleted. */
  readonly requestedByAccountId: string | null;
  readonly state: TurnState;
  readonly createdAt: Date;
  readonly trigger: TurnTrigger;
  /** What a member asked (`ask`, `challenge`, `other_side`, `about` or `mention`); none for an unprompted turn. */
  readonly askKind: AskKind | null;
  /** The message an unprompted turn answers, or the one a pointed ask or a mention is about; none for a plain ask. */
  readonly causeMessageId: string | null;
  /** The answer held back while someone types; none otherwise. */
  readonly held: HeldAnswer | null;
}

/** The ask an AI message answers. `byAccountId` is none once the asker's account was deleted. */
export interface AskedFor {
  readonly kind: AskKind;
  readonly byAccountId: string | null;
  readonly aboutMessageId: string | null;
}

export interface AiProvenance {
  readonly roleVersion: string;
  readonly promptVersion: string;
  readonly model: string;
  readonly attemptId: string | undefined;
}

/**
 * The result of settling a queued turn. `support` is how the answer came out (D-301): kept with the turn, it holds IDs of public
 * library passages and counts and never a word.
 */
export type TurnOutcome =
  | {
      readonly state: 'declined' | 'failed';
      readonly at: Date;
      readonly dispatched: boolean;
      readonly support?: AnswerSupportRecord;
    }
  | {
      readonly state: 'completed';
      readonly at: Date;
      readonly messageId: string;
      readonly provenance: AiProvenance;
      readonly support?: AnswerSupportRecord;
    };

/** An unprompted turn the router decided: allowed (queued for the worker) or refused (settled at once, posts nothing). */
export interface NewDecision {
  readonly turnId: string;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  readonly trigger: SpeechTrigger;
  readonly causeMessageId: string;
  readonly decision: { readonly kind: 'allowed' } | { readonly kind: 'refused'; readonly cap: RefusalCap };
  readonly counts: CapCounts;
  readonly now: Date;
}

/** Why a turn that was already paid for was not posted, or a scene stopped, kept on the turn. */
export type DroppedReason = 'nobody_here_at_post' | 'human_spoke' | 'typing_hold';

/** The lines of a scene that passed code's checks and the support check, kept until they are said. */
export interface ScenePlan {
  readonly lines: readonly PlannedLine[];
  /** The attempt that planned them. */
  readonly attemptId: string;
  /** How the scene's lines came out of the support check; the same record every posted line carries. */
  readonly support?: AnswerSupportRecord;
}

/** The first row of a scene or a greeting, as the router decided it. */
export interface NewScene {
  readonly turnId: string;
  readonly discussionId: string;
  /** The resident whose line comes first. */
  readonly residentId: ResidentId;
  readonly trigger: SceneTrigger;
  readonly decision: { readonly kind: 'allowed' } | { readonly kind: 'refused'; readonly cap: RefusalCap };
  readonly counts: CapCounts;
  /**
   * The lines the scene may still say after its first, held against the room's allowance and its hourly ceiling from now until they are
   * said or the scene stops: `maxLines - 1` for a scene, none for a welcome or a refusal.
   */
  readonly reservedLines: number;
  readonly now: Date;
}

/** A scene's first row, as the worker reads it. */
export interface SceneRow {
  readonly turnId: string;
  readonly roomId: string;
  readonly discussionId: string;
  readonly trigger: SceneTrigger;
  readonly state: TurnState;
  readonly residentId: ResidentId;
  readonly createdAt: Date;
  /** The lines still to be said; none before the plan is kept and none once the scene has ended. */
  readonly plan: ScenePlan | undefined;
  /** How many lines of the scene were posted. */
  readonly posted: number;
  readonly dropped: DroppedReason | undefined;
}

/** A later line of a scene: a completed turn with its message. */
export interface NewSceneLine {
  readonly turnId: string;
  readonly sceneId: string;
  readonly line: number;
  readonly discussionId: string;
  readonly residentId: ResidentId;
  readonly messageId: string;
  readonly trigger: SceneTrigger;
  readonly counts: CapCounts;
  readonly provenance: AiProvenance;
  readonly support?: AnswerSupportRecord;
  readonly now: Date;
}

/**
 * The room's AI turns, asked or unprompted: the rate-bound ledger and the provenance of every AI message. An AI
 * message cannot exist without a row here that names what set it going (D-068, D-164).
 */
export interface AiStore {
  /**
   * Asks counted against the bounds: the room's over the UTC day and the person's over the last hour.
   * Queued, answered and declined asks count, and failed ones that reached the provider (`dispatched`); only an
   * ask that never reached the provider is not counted. `personRequests` is every ask of the person, whatever
   * became of it.
   */
  countAsks(
    lock: RoomLock,
    query: { readonly accountId: string; readonly dayStart: Date; readonly hourStart: Date },
  ): Promise<{ readonly room: number; readonly person: number; readonly personRequests: number }>;
  /**
   * Asks of this discussion still queued and not lapsed at `now`, by resident. A resident preparing an unprompted answer
   * is not one: it never stops a member from asking.
   */
  openAsks(lock: RoomLock, discussionId: string, now: Date): Promise<readonly ResidentId[]>;
  /** The caller's newest ask of this discussion that ended without a contribution since `since`. */
  lastUnansweredAsk(
    lock: RoomLock,
    discussionId: string,
    accountId: string,
    since: Date,
  ): Promise<{ readonly residentId: ResidentId; readonly state: 'declined' | 'failed' } | undefined>;
  /** Writes a member's ask as a queued turn. */
  insertAsk(lock: RoomLock, ask: AiTurnRow & { readonly commandId: string }): Promise<void>;
  /** For these AI messages, what the member asked that they answer: the kind, who asked and which message it was about. */
  askedFor(lock: RoomLock, messageIds: readonly string[]): Promise<ReadonlyMap<string, AskedFor>>;
  /** The turn by ID inside the room's lock, for the worker's apply step. */
  read(lock: RoomLock, turnId: string): Promise<AiTurnRow | undefined>;
  /**
   * Settles a queued turn and clears any held answer. A turn that reached the provider stays counted: settling never
   * lowers `dispatched`, so a later "nothing was sent" cannot take back a call that was paid for.
   */
  settle(lock: RoomLock, turnId: string, outcome: TurnOutcome): Promise<void>;
  /**
   * Keeps the answer the model gave while posting is put off. The turn is marked as having reached the provider in the same
   * statement, so it counts against the caps whatever becomes of the words.
   */
  hold(lock: RoomLock, turnId: string, held: HeldAnswer): Promise<void>;
  /**
   * The ask a job names, found without a room lock from the job's own universe, with the asker only if that
   * universe belongs to them. The worker uses it to learn which room to lock.
   */
  forJob(scope: PersonalScopeTx, turnId: string): Promise<AiTurnRow | undefined>;
  /** Whether a turn, allowed or refused, already exists for this message and trigger. */
  decidedFor(lock: RoomLock, causeMessageId: string, trigger: SpeechTrigger): Promise<boolean>;
  /** The counts the unprompted caps compare at `now`, for the resident that would speak and the message's author. */
  capCounts(
    lock: RoomLock,
    query: {
      readonly now: Date;
      /** The resident that would speak; none when the room has no resident of the role the trigger asks for. */
      readonly residentId: ResidentId | undefined;
      readonly authorAccountId: string | null;
    },
  ): Promise<CapCounts>;
  /** Writes the router's decision as a turn row, in the same transaction as what follows from it. */
  insertDecision(lock: RoomLock, decision: NewDecision): Promise<void>;

  // --- Scenes and greetings (v6 5.4) ---------------------------------------------------------

  /**
   * Writes the first row of a scene or a greeting: allowed (queued, it will pay for the model call) or refused by a cap (settled at
   * once, posts nothing). The row's ID is the scene's, so the same window decided twice writes one row; false when it already exists.
   */
  insertScene(lock: RoomLock, scene: NewScene): Promise<boolean>;
  /** A scene's first row, with the planned lines that remain and how many of its lines were posted. */
  readScene(lock: RoomLock, turnId: string): Promise<SceneRow | undefined>;
  /**
   * Keeps the lines that passed the checks on the scene's first row, and marks the turn as having reached the provider. The lines held
   * back for the scene shrink to the ones the plan kept after its first.
   */
  keepPlan(lock: RoomLock, turnId: string, plan: ScenePlan): Promise<void>;
  /**
   * Writes a later line of a scene as a turn of its own, completed with its message: the ledger counts exactly the lines that were said.
   * The line stops being held back for the scene, since it now counts as a turn.
   */
  insertLine(lock: RoomLock, line: NewSceneLine): Promise<void>;
  /** Ends a scene: its plan is cleared, the lines it held back and did not say are given back, and, when a reason is given, the reason is kept on its first row. */
  endScene(lock: RoomLock, turnId: string, dropped?: DroppedReason): Promise<void>;
  /** Keeps why a turn that was paid for was not posted. The turn is settled by `settle`. */
  markDropped(lock: RoomLock, turnId: string, reason: DroppedReason): Promise<void>;
  /**
   * Ends the room's scenes whose jobs are taken to be lost: a first row still queued, or a plan still kept, that was made before
   * `before`. A queued first row ends `failed` and counted (the call may have been made); a kept plan is cleared.
   */
  lapseScenes(lock: RoomLock, before: Date, at: Date): Promise<void>;
}

/** What the router reads about a room that no other store holds. */
export interface CastStore {
  /** Current members whose AI level is not Off. */
  listeners(lock: RoomLock): Promise<number>;
  /** Person messages after `sequence` in a discussion by anyone but the author, and AI messages after it. */
  activityAfter(
    lock: RoomLock,
    discussionId: string,
    sequence: number,
    authorAccountId: string | null,
  ): Promise<{ readonly byOthers: number; readonly byAi: number }>;
  /** How many messages (of any kind but a tombstone) the account has written in the room. */
  messagesBy(lock: RoomLock, accountId: string): Promise<number>;
  /** Until when someone is typing in the discussion, if anyone is (D-165). Never says who. */
  typingUntil(lock: RoomLock, discussionId: string, now: Date): Promise<Date | undefined>;
  // --- Scenes and the allowance (v6 5.4, 5.5) ----------------------------------------------

  /** What a scene is decided from, beyond the room's caps: when the last scene began, whether residents wait for a person, who has spoken this hour. */
  sceneFacts(lock: RoomLock, now: Date): Promise<SceneRoomFacts>;
  /** Whether the room reasoning scope ran out of budget on the UTC day of `now`: residents rest everywhere until it is over. */
  scopeSpent(lock: RoomLock, now: Date): Promise<boolean>;
  /** Notes that the scope ran out of budget today (idempotent), and forgets the days of more than a week ago. */
  noteScopeSpent(lock: RoomLock, now: Date): Promise<void>;
  /**
   * The people who may be asked in to a scene: present for residents since `since` (a fresh lease, a current member, AI level not Off) who also
   * do not keep their messages out, the one who has been quiet longest first (one who never wrote first), then by account.
   */
  askInCandidates(lock: RoomLock, since: Date, limit: number): Promise<readonly string[]>;
}

/** What a scene is decided from, read under the room lock. */
export interface SceneRoomFacts {
  /** When the newest scene began, whatever became of it; refused scenes and ones that never reached the provider do not count. */
  readonly lastSceneAt: Date | undefined;
  /** The room's newest scene line is later than its newest human message: residents wait for a person. */
  readonly afterScene: boolean;
  /** Unprompted turns of each resident in the last hour that cost a call. */
  readonly residentLastHour: Readonly<Partial<Record<ResidentId, number>>>;
}

/** The settings of a world that decide how much its residents speak. */
export interface ResidentSettings {
  readonly allowance: AllowanceRates;
  readonly scene: SceneSettings;
}
