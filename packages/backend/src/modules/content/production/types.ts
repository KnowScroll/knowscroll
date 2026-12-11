import type { ProductionAttemptAccounting } from '../../../reasoning/public.js';
import type { CallVerdict } from '../domain/answer-check.js';
import type { RuleCode, UnsupportedKind } from '../domain/ask-support.js';

/**
 * Code-only operator outcomes; no prompts, research, drafts or internal provenance. The checker's
 * verdicts are the one exception that holds model-written words: a short problem for each flagged call,
 * kept on the private job for the operator who reads the Scroll (D-198).
 */
export interface RoleReceipt {
  /**
   * `answer_check`: what the answer check said about one draft (D-198). `support_check`: what the support check of a draft said (an ask order's answer, D-250;
   * a document v3 library draft, D-484).
   */
  readonly role: 'writer' | 'checks' | 'answer_check' | 'support_check';
  readonly kind: string;
  /** For the receipt of a superseded draft: the writer run that wrote it, which the job no longer names. */
  readonly runId?: string;
  /** For an `answer_check` receipt: which draft of the writer it checked (1, or 2 after a check repair). */
  readonly draft?: 1 | 2;
  readonly verdicts?: readonly CallVerdict[];
  /** For a `support_check` receipt: how many sentences were checked and which were found unsupported. Numbers and kinds only, never the sentences (D-231). */
  readonly sentences?: number;
  /** For a `support_check` receipt: how many requests' worth of sentences the answer was split into (D-267). */
  readonly batches?: number;
  /** `code` is present when code, not the checker, found the sentence unsupported: the rule its verdict broke (D-265). */
  readonly unsupported?: readonly {
    readonly number: number;
    readonly kind: UnsupportedKind;
    readonly code?: RuleCode;
  }[];
  /**
   * For a `sentences_dropped` receipt: how many sentences the support check still found unsupported and the job served the answer without (D-311). For a `links_dropped`
   * receipt: how many links of a document v3 the compile left out because it could not place them (D-438). A number, never a sentence or a phrase.
   */
  readonly dropped?: number;
  /**
   * For a `support_check` receipt of a document v3 draft (D-484): which checker read it (`minimax` or `anthropic`), how many of the sentences the checker
   * gave a verdict code could not use (`unclear`: the passage it named is not one the sentence cites, or its words are not in it), and the flagged sentences with their words, at most a
   * dozen and clipped: a rejected take stores no draft, so this is how the operator sees what it was rejected for. Model words, private to the operator.
   */
  readonly checker?: string;
  /** For a `support_check` receipt (D-484a): the version of the checker that judged the draft (`support-repair-check.v2`), so a stored receipt never reads as the check that came before it. */
  readonly checkVersion?: string;
  readonly unclear?: number;
  /** For a `support_check` receipt (D-484a): how many sentences code found claim nothing (a title, a heading, a picture's own words, a signpost) and did not ask the checker about. */
  readonly claimFree?: number;
  readonly flagged?: readonly {
    readonly n: number;
    readonly part: string;
    readonly outcome: 'unsupported' | 'unclear';
    readonly kind?: UnsupportedKind;
    readonly code?: RuleCode;
    readonly text: string;
  }[];
  /**
   * For an `answer_trimmed` receipt: how many sentences code took out of the writer's draft before it was checked, because they copied
   * a passage (`copied`) or leaned on a sentence that was taken out or on nothing (`leaning`) (D-348, D-349). Numbers only, never a sentence.
   */
  readonly copied?: number;
  readonly leaning?: number;
  /** For an `answer_trimmed` receipt: how many limits callouts the writer sent that code replaced with its own line (D-371). A number, never a word. */
  readonly limitsReplaced?: number;
  /** For an `answer_trimmed` or a `sentences_dropped` receipt: whether code replaced the title or the dek with its own line (D-351). */
  readonly titleReplaced?: boolean;
  readonly dekReplaced?: boolean;
  readonly attemptId?: string;
  readonly attempts?: readonly ProductionAttemptAccounting[];
  readonly code?: string;
  readonly repaired?: boolean;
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
    /** The key is neither a library recipe nor a stored order; nothing was started. */
    | 'unknown_recipe'
    /** The plan does not allow the recipe to be produced (`codes` says why); no job was reserved and nothing was sent. */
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
