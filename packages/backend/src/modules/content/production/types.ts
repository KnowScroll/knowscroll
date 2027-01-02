import type { ProductionAttemptAccounting } from '../../../reasoning/public.js';

/** Code-only operator outcomes; no prompts, research, drafts or internal provenance. */
export interface RoleReceipt {
  /** `operator`: a person put the story in; nothing here made it. */
  readonly role: 'writer' | 'checks' | 'operator';
  readonly kind: string;
  readonly attemptId?: string;
  readonly attempts?: readonly ProductionAttemptAccounting[];
  readonly code?: string;
  /** Who carried the story in (`cli:<name>`). */
  readonly by?: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}
/** A reasoning run a production job used and closes when the job ends (a run left open would never settle). */
export interface ClosingRun {
  readonly runId: string;
  readonly state: 'completed' | 'failed';
}

export interface ProduceScrollResult {
  /**
   * `paused`: nothing was sent because a daily budget or the provider's quota is used up. The job
   * stays open and a later run resumes it; it is not a verdict on the recipe.
   */
  readonly outcome:
    | 'dry_run'
    | 'published'
    | 'rejected'
    | 'unknown'
    | 'in_progress'
    | 'scope_refused'
    /** The key is no recipe; nothing was started. */
    | 'unknown_recipe'
    /** This process makes no stories (`codes` says so); no job was reserved and nothing was sent. */
    | 'plan_refused'
    | 'paused'
    /** A take above 1 was asked for before every earlier take was rejected; nothing was started. */
    | 'take_refused'
    /** A transient failure fetching public research: the job stays at its research stage and no take was spent. */
    | 'retry_later';
  readonly requestBound: number;
  readonly runId?: string;
  readonly take?: number;
  readonly assetId?: string;
  readonly revision?: number;
  /**
   * Present on the delivery that stored the Scroll: it was stored held for operator review and is
   * not served until `content release` (D-138). A later read of the finished job does not carry it;
   * `content production-status` is the authority on whether the Scroll is held.
   */
  readonly held?: true;
  readonly codes?: readonly string[];
  readonly attempts?: readonly RoleReceipt[];
}
