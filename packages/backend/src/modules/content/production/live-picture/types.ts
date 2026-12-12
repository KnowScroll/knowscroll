import type { Fault, ColourScheme } from '../../domain/live-picture/faults.js';
import type { Verdict } from '../../domain/live-picture/judge.js';
import type { LibraryExample, WriteSample } from '../../domain/live-picture/request.js';

/**
 * The ports and results of the live code generator (#895, D-480). The loop in `make.ts` is pure orchestration over three ports (write, check,
 * judge) and the example library; the operator command builds the real ones (the harness, Chrome, the picture judge), the tests fake them.
 */

/** Requests and tokens a role spent. Counted from the ledger's own attempt rows, so a refused or invalid answer is counted too. */
export interface Usage {
  readonly requests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export const NO_SPEND: Usage = { requests: 0, inputTokens: 0, outputTokens: 0 };

export const addUsage = (a: Usage, b: Usage): Usage => ({
  requests: a.requests + b.requests,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});

/** The writer's answer, as the role's schema keeps it: the program and a few words about it (the plan and the numbers are not stored). */
export interface WriterAnswer {
  readonly title?: string | undefined;
  readonly controls?: string | undefined;
  readonly plan?: unknown;
  readonly numbers?: unknown;
  readonly code: string;
}

/** What the strict judge said of a program: the scores and the fixes it named (the verdict, without the total's derivation). */
export interface JudgedFixes {
  /** The program the judge scored, whole: the judge-fix request asks for this program back with the fixes made. */
  readonly judged: WriterAnswer;
  readonly scores: Verdict['scores'];
  readonly total: number;
  readonly fixes: readonly string[];
}

/**
 * One request to the writer: the picture, the examples, and on a repair the answer to fix and the faults found in it. The judge-fix round
 * (#895, Q44 A) is a request with `judgeFix`: the judged program, its scores and the judge's fixes. When that round's answer has faults, the
 * repair request that follows carries both `judgeFix` (the fixes are still asked) and `repair` (the answer to repair and its faults).
 */
export interface WriteRequest {
  readonly sample: WriteSample;
  readonly examples: readonly LibraryExample[];
  readonly repair?: { readonly previous: WriterAnswer; readonly faultLines: string } | undefined;
  readonly judgeFix?: JudgedFixes | undefined;
  /** Which attempt and round this is: names the run, so a log can say which. */
  readonly attempt: number;
  readonly round: number;
}

export type WriteOutcome =
  | { readonly kind: 'written'; readonly answer: WriterAnswer; readonly usage: Usage }
  /**
   * Nothing usable: `code` says why (an outcome of the harness). `stop` is true when no attempt should go on (a cap is used up, or the
   * harness refused). `unknown` is true when the request left and its outcome is not known (the deadline passed): it may have been paid for
   * and is never sent again, but it ends only the attempt that made it.
   */
  | {
      readonly kind: 'failed';
      readonly code: string;
      readonly usage: Usage;
      readonly stop: boolean;
      readonly unknown?: boolean | undefined;
    };

export type WriteProgram = (request: WriteRequest, signal: AbortSignal) => Promise<WriteOutcome>;

/** One screenshot of the picture (the frame) in a colour scheme at one whole state. */
export interface Shot {
  readonly state: number;
  readonly mediaType: 'image/jpeg';
  readonly bytes: Uint8Array;
}

export interface CheckRequest {
  readonly program: string;
  /** The states the picture goes through, in order: the checker runs the program at each and at quarter steps between. */
  readonly states: readonly Readonly<Record<string, unknown>>[];
  /** The picture's id: the seed of the pen's hand, as the reader's frame sends it. */
  readonly seed: string;
  /** Screenshots at every whole state in the light scheme, for the judge. */
  readonly shots: boolean;
}

export interface CheckResult {
  readonly faults: readonly Fault[];
  /** The height the program asked for with `kit.finish` (220 to 360), when it got that far. */
  readonly height?: number | undefined;
  readonly shots: readonly Shot[];
  /** Whether the real fonts were in the frame (the checker refuses to pass a program drawn with fallback fonts unless told). */
  readonly fonts: 'real' | 'fallback';
  readonly millis: number;
  /** The colour schemes the program was run in: a timeout ends the run early. */
  readonly schemes: readonly ColourScheme[];
}

export type CheckProgram = (request: CheckRequest, signal: AbortSignal) => Promise<CheckResult>;

export interface JudgeRequest {
  readonly sample: WriteSample;
  /** One screenshot per paragraph (at most eight), in order, with the label the judge is told. */
  readonly pictures: readonly { readonly label: string; readonly paragraph: string; readonly shot: Shot }[];
  /** Names this judgement in the ledger: attempt number. */
  readonly attempt: number;
}

export type JudgeOutcome =
  | { readonly kind: 'judged'; readonly verdict: Verdict; readonly usage: Usage }
  | { readonly kind: 'not_judged'; readonly code: string; readonly usage: Usage; readonly stop: boolean };

export type JudgeProgram = (request: JudgeRequest, signal: AbortSignal) => Promise<JudgeOutcome>;
