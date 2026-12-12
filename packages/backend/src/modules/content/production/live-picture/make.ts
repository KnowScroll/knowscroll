import { checkLiveProgram } from '../../domain/live-picture/program-check.js';
import {
  countByKind,
  distinctFaults,
  faultsOfProgramCheck,
  repairLines,
  type Fault,
} from '../../domain/live-picture/faults.js';
import { judgedIndexes, LIVE_PICTURE_GATE, passesGate, type Verdict } from '../../domain/live-picture/judge.js';
import { nearestExamples, type LibraryExample, type WriteSample } from '../../domain/live-picture/request.js';
import {
  addUsage,
  NO_SPEND,
  type CheckProgram,
  type JudgeOutcome,
  type JudgedFixes,
  type JudgeProgram,
  type JudgeRequest,
  type Shot,
  type Usage,
  type WriteProgram,
  type WriteRequest,
  type WriterAnswer,
} from './types.js';

/**
 * The live code generator's loop (#895, D-480), ported from the round-6 prototype (`gen3.mjs`): `best` independent attempts for one picture, each
 * a first answer and up to `rounds` repairs sent back with the checker's exact fault lines; every attempt that ends clean is judged from its
 * screenshots by the strict judge, and the best total wins if it reaches the gate. Pure orchestration over three ports (write, check, judge) so
 * the tests run it with fakes and no model.
 *
 * Failure rules. A model call that comes back unusable ends that attempt (a repair of nothing is not sent); a cap that is used up, or a refusal of
 * the harness, ends every attempt (`stopped`). A call whose outcome is unknown (the request left and the deadline passed: it may have been paid for)
 * is never sent again, and ends only the attempt that made it: the other attempts' requests are separate calls, so they go on to be checked and
 * judged. The checker is run one program at a time: it starts a browser. A checker that cannot run at all (no Chrome) is the operator's to find
 * first (`preflight`), so it throws and nothing here swallows it.
 *
 * The judge-fix round (#895, owner Q44 A, 12 Dec 2026). When the best judged attempt is under the gate and its verdict names fixes, ONE more
 * request goes to the writer (the same role, harness, ledger and `max_tokens`): that attempt's program, the judge's scores and its fixes, asking
 * for the whole program back with the fixes made and nothing else redesigned. The answer goes through the same checker; if it has faults the usual
 * repair requests (at most `rounds`) are sent for it, the judge's fixes still attached. If it ends clean the judge scores it, and the higher total
 * of the earlier and the new program wins (a tie keeps the earlier). If it does not end clean, or cannot be judged, the earlier program is kept.
 * Exactly one such round, never a loop; `judgeFix: false` (`--judge-fix 0`) skips it; the gate is unchanged. See {@link requestBounds} for the
 * most requests a make can use.
 */

export const DEFAULT_BEST = 3;
export const DEFAULT_ROUNDS = 2;
/** The most attempts and repair rounds a command may ask for: a bound on what one command can spend. */
export const MAX_BEST = 5;
export const MAX_ROUNDS = 4;

export interface MakeOptions {
  readonly best: number;
  readonly rounds: number;
  /** The one judge-fix round (default true: `--judge-fix 1`). */
  readonly judgeFix?: boolean | undefined;
}

export interface BoundedOptions {
  readonly best: number;
  readonly rounds: number;
  readonly judgeFix: boolean;
}

/**
 * The most requests one `make` may send, for the operator's terminal and the docs: the attempts send `best x (1 + rounds)` writer requests (a first
 * request that came back unusable is sent once more, never after an unknown outcome: `writerWithResends` counts that too), the judge-fix round adds
 * at most `1 + rounds` (one request and its repairs, never resent), and the judge is asked once for each clean attempt and once for a clean judge-fix
 * program. At the default (best 3, rounds 2): 9 writer requests (12 with resends) and 3 judge requests without the round; 12 (15) and 4 with it.
 * The daily caps of the roles (writer 100 requests and 3,000,000 tokens on dev, the judge role's own) are unchanged: they end a run that reaches them.
 */
export function requestBounds(options: MakeOptions): {
  readonly writer: number;
  readonly writerWithResends: number;
  readonly judge: number;
} {
  const bounded = boundedOptions(options);
  const attempts = bounded.best * (1 + bounded.rounds);
  const fix = bounded.judgeFix ? 1 + bounded.rounds : 0;
  return {
    writer: attempts + fix,
    writerWithResends: attempts + bounded.best + fix,
    judge: bounded.best + (bounded.judgeFix ? 1 : 0),
  };
}

export interface MakeDependencies {
  readonly write: WriteProgram;
  readonly check: CheckProgram;
  readonly judge: JudgeProgram;
  readonly library: readonly LibraryExample[];
  /** A short line for the operator's terminal as the work goes (never a program). */
  readonly progress?: ((line: string) => void) | undefined;
  /** Where the operator wants to see what was written (`--save-dir`). Never needed to run; a failure in it never fails the run. */
  readonly observe?: MakeObserver | undefined;
}

/** What an attempt's round gave, for an operator who wants to look at it. */
export interface RoundSeen {
  readonly attempt: number;
  readonly round: number;
  readonly answer: WriterAnswer;
  /** Every fault the checker found (the store-time check's reasons too), in the checker's order. */
  readonly faults: readonly Fault[];
  /** The states a paragraph sets, so a fault's place can be said as the writer is told it. */
  readonly paragraphStates: ReadonlySet<number>;
  /** The screenshots of the whole states, light scheme (none when the program was refused before it ran). */
  readonly shots: readonly Shot[];
  /** `judge-fix` for a request of the judge-fix round (`attempt` is then the attempt whose program was fixed, `round` counts the round's own requests). */
  readonly stage?: 'judge-fix' | undefined;
}

/** What the judge was shown and said for one clean attempt. */
export interface JudgementSeen {
  readonly attempt: number;
  readonly pictures: JudgeRequest['pictures'];
  readonly outcome: JudgeOutcome;
  readonly stage?: 'judge-fix' | undefined;
}

/** Each is awaited and its failure is swallowed (and said in the progress line): saving what was written must never end a run that spends money. */
export interface MakeObserver {
  readonly round?: ((seen: RoundSeen) => Promise<void> | void) | undefined;
  readonly judgement?: ((seen: JudgementSeen) => Promise<void> | void) | undefined;
}

/** What happened in one request to the writer and the check that followed. */
export interface RoundReport {
  readonly round: number;
  /** `checked` (the program ran in Chrome), `program_check` (refused before it ran), or the code of a call that gave nothing. */
  readonly result: string;
  readonly faults: number;
  readonly kinds: Readonly<Record<string, number>>;
  /**
   * The faults with the place and the colour scheme left out (see `distinctFaults`): a picture of 12 states is looked at in 90 places, so one text
   * that is too small is 90 faults and 1 distinct fault. The number to read a round by.
   */
  readonly distinct?: number | undefined;
  readonly distinctKinds?: Readonly<Record<string, number>> | undefined;
  readonly lines?: number | undefined;
  readonly millis?: number | undefined;
}

export interface AttemptReport {
  readonly attempt: number;
  readonly rounds: readonly RoundReport[];
  /** The round whose program is this attempt's best (the first clean one, else the one with fewest faults). */
  readonly bestRound?: number | undefined;
  readonly faultsLeft?: number | undefined;
  readonly clean: boolean;
  readonly judged?:
    { readonly total: number; readonly scores: Verdict['scores']; readonly fixes: readonly string[] } | undefined;
  /** Why a clean attempt was not judged. */
  readonly notJudged?: string | undefined;
}

export interface Winner {
  readonly attempt: number;
  /** The round of the attempt, or of the judge-fix round when `source` is `judge-fix`. */
  readonly round: number;
  /** `judge-fix`: the program the judge-fix round gave, which scored higher than the program it was asked to fix. */
  readonly source: 'attempt' | 'judge-fix';
  readonly answer: WriterAnswer;
  readonly verdict: Verdict;
  /** The height the program asked for, when known. */
  readonly height?: number | undefined;
}

export type Decision =
  /** A winner reached the gate: store it. */
  | 'store'
  /** At least one attempt was judged and the best is under the gate: the fixed picture stays. */
  | 'below_gate'
  /** No attempt ended without faults: the fixed picture stays. */
  | 'no_clean_attempt'
  /** Attempts ended clean but none could be judged (the judge's cap, or an unusable answer). */
  | 'not_judged'
  /** A cap was used up, or an outcome that must not be resent ended the run. */
  | 'stopped';

/** The judge-fix round of one make (#895, Q44 A): asked or why not, what its requests found, how it scored and which program won. */
export interface JudgeFixReport {
  readonly requested: boolean;
  /**
   * Not requested: `off` (`--judge-fix 0`), `no_judged_attempt`, `at_gate`, `no_fixes`, `stopped` (a cap or a refusal ended the run) or `aborted`.
   * Requested: `better` (the new program won), `not_better` (it scored the same or lower: the earlier is kept), `not_clean` (still faults after the
   * repairs: the earlier is kept), `no_answer` (no usable program came back: the earlier is kept) or `not_judged` (the new program could not be judged:
   * the earlier is kept).
   */
  readonly why: string;
  /** The program the fixes were asked for, as it was judged. */
  readonly earlier?:
    { readonly attempt: number; readonly total: number; readonly scores: Verdict['scores'] } | undefined;
  /** How many fixes were sent. */
  readonly fixes: number;
  /** The round's requests: the fix request, then its checker repairs. */
  readonly rounds: readonly RoundReport[];
  readonly clean: boolean;
  /** The new program's score, when it was judged. */
  readonly judged?:
    { readonly total: number; readonly scores: Verdict['scores']; readonly fixes: readonly string[] } | undefined;
  /** Which program the run went on with. */
  readonly kept?: 'earlier' | 'judge-fix' | undefined;
  /** What this round alone spent (it is also in the totals). */
  readonly writer: Usage;
  readonly judge: Usage;
}

export interface MakeResult {
  readonly decision: Decision;
  /** The decision in plain words, for the operator. */
  readonly why: string;
  readonly gate: number;
  readonly winner?: Winner | undefined;
  readonly attempts: readonly AttemptReport[];
  readonly judgeFix: JudgeFixReport;
  /** Everything the run spent, the judge-fix round included. */
  readonly writer: Usage;
  readonly judge: Usage;
  readonly exampleKeys: readonly string[];
  readonly stoppedBy?: string | undefined;
}

interface Candidate {
  readonly round: number;
  readonly answer: WriterAnswer;
  readonly faults: readonly Fault[];
  readonly shots: readonly Shot[];
  readonly height: number | undefined;
}

/** Zero faults beats any; otherwise fewer faults. A tie keeps the earlier round (the prototype's rule). */
const better = (candidate: Candidate, held: Candidate | undefined): boolean =>
  held === undefined ||
  (candidate.faults.length === 0 && held.faults.length > 0) ||
  (candidate.faults.length > 0 && candidate.faults.length < held.faults.length);

/** The most a command's request may be: attempts and rounds are bounded here as well as by the operator's parsing. */
export function boundedOptions(options: MakeOptions): BoundedOptions {
  return {
    best: Math.min(MAX_BEST, Math.max(1, Math.trunc(options.best))),
    rounds: Math.min(MAX_ROUNDS, Math.max(0, Math.trunc(options.rounds))),
    judgeFix: options.judgeFix !== false,
  };
}

/** The judge-fix round's outcome in the words of the operator's `why` line. */
const FIX_WORDS: Readonly<Record<string, string>> = {
  better: 'its program scored higher',
  not_better: 'its program did not score higher, so the earlier one was kept',
  not_clean: 'its program still had faults after the repairs, so the earlier one was kept',
  no_answer: 'no usable program came back, so the earlier one was kept',
  not_judged: 'its program could not be judged, so the earlier one was kept',
};

const spentBetween = (after: Usage, before: Usage): Usage => ({
  requests: after.requests - before.requests,
  inputTokens: after.inputTokens - before.inputTokens,
  outputTokens: after.outputTokens - before.outputTokens,
});

/** The states a paragraph sets (the others are reached with a control). */
const paragraphStatesOf = (sample: WriteSample): ReadonlySet<number> =>
  new Set(sample.steps.flatMap((step, index) => (step.paragraph === undefined ? [] : [index])));

export async function makeLivePicture(
  deps: MakeDependencies,
  sample: WriteSample,
  requested: MakeOptions,
  signal: AbortSignal,
): Promise<MakeResult> {
  const options = boundedOptions(requested);
  const examples = nearestExamples(sample, deps.library, 2);
  const paragraphStates = paragraphStatesOf(sample);
  const states = sample.steps.map((step) => step.state);
  const seed = typeof sample.picture['id'] === 'string' ? sample.picture['id'] : 'live';
  const say = (line: string): void => deps.progress?.(line);
  let writer: Usage = NO_SPEND;
  let judgeSpend: Usage = NO_SPEND;
  let stoppedBy: string | undefined;
  const stop = (code: string): void => {
    stoppedBy ??= code;
  };
  // Saving what was written is the operator's convenience: it is awaited, so the files are there when the line is printed, and it never fails a run.
  const observed = async (work: (() => Promise<void> | void) | undefined): Promise<void> => {
    if (work === undefined) return;
    try {
      await work();
    } catch {
      say('could not save what was written (the run goes on)');
    }
  };

  // The checker starts a browser: one program at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run;
  };

  /**
   * One request to the writer and the check of its answer, for an attempt's round or the judge-fix round's. Returns the candidate the answer
   * made, or `undefined` when the request gave nothing usable or the checker could not run (the round is then in `rounds` and the caller stops).
   */
  const writeAndCheck = async (params: {
    readonly label: string;
    readonly stage?: 'judge-fix' | undefined;
    readonly attempt: number;
    readonly round: number;
    readonly request: WriteRequest;
    readonly rounds: RoundReport[];
    /** The prototype's one resend when nothing usable came back at the very start of an attempt. Never in the judge-fix round. */
    readonly resend: boolean;
  }): Promise<Candidate | undefined> => {
    const { label, stage, attempt, round, request, rounds } = params;
    say(`${label} round ${String(round)}: writing`);
    let written = await deps.write(request, signal);
    // The prototype's one retry when nothing usable came back at the start (a dropped answer): a new run, the same request. Never after an
    // unknown outcome: that request may have been paid for, and the harness does not allow it to be sent again.
    if (written.kind === 'failed' && params.resend && !written.stop && written.unknown !== true && !signal.aborted) {
      writer = addUsage(writer, written.usage);
      written = await deps.write(request, signal);
    }
    writer = addUsage(writer, written.usage);
    if (written.kind === 'failed') {
      rounds.push({ round, result: written.code, faults: 0, kinds: {} });
      if (written.unknown === true)
        say(
          `${label} round ${String(round)}: no answer in time; ${stage === 'judge-fix' ? 'the judge-fix round' : 'this attempt'} ends`,
        );
      if (written.stop) stop(written.code);
      return undefined;
    }
    const answer = written.answer;
    const code = answer.code;
    const refused = checkLiveProgram(code);
    let faults: readonly Fault[];
    let shots: readonly Shot[] = [];
    let height: number | undefined;
    let millis: number | undefined;
    if (!refused.ok) {
      faults = faultsOfProgramCheck(refused.reasons);
    } else {
      say(`${label} round ${String(round)}: checking`);
      let checked: Awaited<ReturnType<CheckProgram>>;
      try {
        checked = await serial(() => deps.check({ program: code, states, seed, shots: true }, signal));
      } catch (error) {
        // The checker could not run (the operator's preflight is meant to catch this first): nothing more is sent to the writer.
        say(`checker failed: ${error instanceof Error ? error.name : 'error'}`);
        rounds.push({ round, result: 'checker_failed', faults: 0, kinds: {} });
        stop('checker_failed');
        return undefined;
      }
      faults = checked.faults;
      shots = checked.shots;
      height = checked.height;
      millis = checked.millis;
    }
    const distinct = distinctFaults(faults);
    rounds.push({
      round,
      result: refused.ok ? 'checked' : 'program_check',
      faults: faults.length,
      kinds: countByKind(faults),
      distinct: distinct.total,
      distinctKinds: distinct.kinds,
      lines: code.split('\n').length,
      ...(millis === undefined ? {} : { millis }),
    });
    say(`${label} round ${String(round)}: ${String(faults.length)} faults (${String(distinct.total)} distinct)`);
    await observed(() => deps.observe?.round?.({ attempt, round, answer, faults, paragraphStates, shots, stage }));
    return { round, answer, faults, shots, height };
  };

  const attemptOf = async (attempt: number): Promise<{ report: AttemptReport; best: Candidate | undefined }> => {
    const rounds: RoundReport[] = [];
    let best: Candidate | undefined;
    let previous: { readonly answer: WriterAnswer; readonly faults: readonly Fault[] } | undefined;
    for (let round = 0; round <= options.rounds; round += 1) {
      if (stoppedBy !== undefined || signal.aborted) break;
      const candidate = await writeAndCheck({
        label: `attempt ${String(attempt + 1)}`,
        attempt,
        round,
        request: {
          sample,
          examples,
          repair:
            previous === undefined
              ? undefined
              : { previous: previous.answer, faultLines: repairLines(previous.faults, paragraphStates) },
          attempt,
          round,
        },
        rounds,
        resend: round === 0,
      });
      if (candidate === undefined) break;
      if (better(candidate, best)) best = candidate;
      if (candidate.faults.length === 0) break;
      previous = { answer: candidate.answer, faults: candidate.faults };
    }
    const clean = best !== undefined && best.faults.length === 0;
    return {
      report: {
        attempt,
        rounds,
        bestRound: best?.round,
        faultsLeft: best?.faults.length,
        clean,
      },
      best,
    };
  };

  /** Judges one clean candidate from its screenshots (light scheme, one per paragraph, at most eight). `undefined` when it has none to show. */
  const judgeOf = async (
    attempt: number,
    label: string,
    candidate: Candidate,
    stage?: 'judge-fix',
  ): Promise<JudgeOutcome | undefined> => {
    const paragraphShots = candidate.shots.filter((shot) => paragraphStates.has(shot.state));
    const chosen = judgedIndexes(paragraphShots.length).map((index) => paragraphShots[index] as Shot);
    if (chosen.length === 0) return undefined;
    say(`${label}: judging`);
    const pictures = chosen.map((shot) => ({
      label: `Paragraph ${String(shot.state + 1)}`,
      paragraph: sample.steps[shot.state]?.paragraph ?? '',
      shot,
    }));
    const outcome = await deps.judge({ sample, attempt, pictures }, signal);
    judgeSpend = addUsage(judgeSpend, outcome.usage);
    await observed(() => deps.observe?.judgement?.({ attempt, pictures, outcome, stage }));
    if (outcome.kind === 'not_judged' && outcome.stop) stop(outcome.code);
    return outcome;
  };

  const made = await Promise.all(Array.from({ length: options.best }, (_, attempt) => attemptOf(attempt)));

  // Every clean attempt is judged from its screenshots (light scheme, one per paragraph, at most eight).
  const judged = await Promise.all(
    made.map(async ({ report, best }) => {
      if (best === undefined || !report.clean || stoppedBy !== undefined || signal.aborted) return { report, best };
      const outcome = await judgeOf(report.attempt, `attempt ${String(report.attempt + 1)}`, best);
      if (outcome === undefined) return { report: { ...report, notJudged: 'no_screenshots' }, best };
      if (outcome.kind === 'not_judged') return { report: { ...report, notJudged: outcome.code }, best };
      return {
        report: {
          ...report,
          judged: { total: outcome.verdict.total, scores: outcome.verdict.scores, fixes: outcome.verdict.fixes },
        },
        best,
      };
    }),
  );

  const attempts = judged.map((entry) => entry.report);
  const scored = judged.flatMap((entry) =>
    entry.best !== undefined && entry.report.judged !== undefined ? [{ entry, judged: entry.report.judged }] : [],
  );
  // Best total wins; a tie goes to the earlier attempt.
  scored.sort((a, b) => b.judged.total - a.judged.total || a.entry.report.attempt - b.entry.report.attempt);
  const top = scored[0];
  let winner: Winner | undefined;
  if (top?.entry.best !== undefined)
    winner = {
      attempt: top.entry.report.attempt,
      round: top.entry.best.round,
      source: 'attempt',
      answer: top.entry.best.answer,
      verdict: { scores: top.judged.scores, total: top.judged.total, fixes: top.judged.fixes },
      height: top.entry.best.height,
    };

  // The judge-fix round (Q44 A): one request with the judge's fixes for the best judged program when it is under the gate, never a loop.
  let judgeFix: JudgeFixReport = {
    requested: false,
    why: 'off',
    fixes: 0,
    rounds: [],
    clean: false,
    writer: NO_SPEND,
    judge: NO_SPEND,
  };
  const notAsked = (why: string): JudgeFixReport => ({ ...judgeFix, why });
  if (!options.judgeFix) judgeFix = notAsked('off');
  else if (winner === undefined) judgeFix = notAsked('no_judged_attempt');
  else if (passesGate(winner.verdict.total)) judgeFix = notAsked('at_gate');
  else if (winner.verdict.fixes.length === 0) judgeFix = notAsked('no_fixes');
  else if (stoppedBy !== undefined) judgeFix = notAsked('stopped');
  else if (signal.aborted) judgeFix = notAsked('aborted');
  else {
    const earlier = winner;
    const writerBefore = writer;
    const judgeBefore = judgeSpend;
    const asked: JudgedFixes = {
      judged: earlier.answer,
      scores: earlier.verdict.scores,
      total: earlier.verdict.total,
      fixes: earlier.verdict.fixes,
    };
    const rounds: RoundReport[] = [];
    let fixed: Candidate | undefined;
    let previous: { readonly answer: WriterAnswer; readonly faults: readonly Fault[] } | undefined;
    for (let round = 0; round <= options.rounds; round += 1) {
      if (stoppedBy !== undefined || signal.aborted) break;
      const candidate = await writeAndCheck({
        label: 'judge-fix',
        stage: 'judge-fix',
        attempt: earlier.attempt,
        round,
        request: {
          sample,
          examples,
          judgeFix: asked,
          repair:
            previous === undefined
              ? undefined
              : { previous: previous.answer, faultLines: repairLines(previous.faults, paragraphStates) },
          attempt: earlier.attempt,
          round,
        },
        rounds,
        resend: false,
      });
      if (candidate === undefined) break;
      if (better(candidate, fixed)) fixed = candidate;
      if (candidate.faults.length === 0) break;
      previous = { answer: candidate.answer, faults: candidate.faults };
    }
    const clean = fixed !== undefined && fixed.faults.length === 0;
    let outcome: JudgeOutcome | undefined;
    if (fixed !== undefined && clean && stoppedBy === undefined && !signal.aborted)
      outcome = await judgeOf(earlier.attempt, 'judge-fix', fixed, 'judge-fix');
    const verdict = outcome?.kind === 'judged' ? outcome.verdict : undefined;
    // The higher total wins; a tie keeps the earlier program.
    const wins = verdict !== undefined && verdict.total > earlier.verdict.total;
    if (fixed !== undefined && verdict !== undefined && wins)
      winner = {
        attempt: earlier.attempt,
        round: fixed.round,
        source: 'judge-fix',
        answer: fixed.answer,
        verdict,
        height: fixed.height,
      };
    const why = wins
      ? 'better'
      : verdict !== undefined
        ? 'not_better'
        : !clean
          ? fixed === undefined
            ? 'no_answer'
            : 'not_clean'
          : 'not_judged';
    judgeFix = {
      requested: true,
      why,
      earlier: { attempt: earlier.attempt, total: earlier.verdict.total, scores: earlier.verdict.scores },
      fixes: asked.fixes.length,
      rounds,
      clean,
      ...(verdict === undefined
        ? {}
        : { judged: { total: verdict.total, scores: verdict.scores, fixes: verdict.fixes } }),
      kept: wins ? 'judge-fix' : 'earlier',
      writer: spentBetween(writer, writerBefore),
      judge: spentBetween(judgeSpend, judgeBefore),
    };
    say(
      wins && verdict !== undefined
        ? `judge-fix: the new program scored ${String(verdict.total)} of 10 against ${String(earlier.verdict.total)}: it is kept`
        : `judge-fix: the earlier program is kept (${why})`,
    );
  }

  const base = {
    gate: LIVE_PICTURE_GATE,
    attempts,
    judgeFix,
    writer,
    judge: judgeSpend,
    exampleKeys: examples.map((e) => e.key),
  };
  const afterFix = judgeFix.requested
    ? ` (a judge-fix round was tried: ${FIX_WORDS[judgeFix.why] ?? judgeFix.why})`
    : '';
  if (winner !== undefined) {
    const total = winner.verdict.total;
    if (passesGate(total))
      return {
        ...base,
        decision: 'store',
        why:
          winner.source === 'judge-fix'
            ? `the judge-fix round's program (of attempt ${String(winner.attempt + 1)}) scored ${String(total)} of 10, at or above the gate of ${String(LIVE_PICTURE_GATE)}`
            : `attempt ${String(winner.attempt + 1)} scored ${String(total)} of 10, at or above the gate of ${String(LIVE_PICTURE_GATE)}`,
        winner,
        stoppedBy,
      };
    return {
      ...base,
      decision: 'below_gate',
      why: `the best judged total was ${String(total)} of 10, below the gate of ${String(LIVE_PICTURE_GATE)}${afterFix}: the fixed picture stays`,
      winner,
      stoppedBy,
    };
  }
  const cleanCount = judged.filter((entry) => entry.report.clean).length;
  if (cleanCount > 0 && stoppedBy === undefined)
    return {
      ...base,
      decision: 'not_judged',
      why: 'attempts ended clean but the judge gave no usable verdict: the fixed picture stays',
    };
  if (stoppedBy !== undefined)
    return {
      ...base,
      decision: 'stopped',
      why: `the run was stopped (${stoppedBy}) before a picture was judged: the fixed picture stays`,
      stoppedBy,
    };
  const fewest = Math.min(...attempts.map((attempt) => attempt.faultsLeft ?? Number.POSITIVE_INFINITY));
  const unknowns = attempts.filter((attempt) => attempt.rounds.some((round) => round.result === 'unknown')).length;
  const late =
    unknowns === 0
      ? ''
      : `; ${String(unknowns)} attempt${unknowns === 1 ? '' : 's'} ended on an answer that did not come in time and was never resent`;
  return {
    ...base,
    decision: 'no_clean_attempt',
    why: Number.isFinite(fewest)
      ? `no attempt passed the checker (the fewest faults left: ${String(fewest)}${late}): the fixed picture stays`
      : `no attempt gave a usable program${late}: the fixed picture stays`,
  };
}
