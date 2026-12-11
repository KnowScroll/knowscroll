import { checkLiveProgram } from '../../domain/live-picture/program-check.js';
import { countByKind, faultsOfProgramCheck, repairLines, type Fault } from '../../domain/live-picture/faults.js';
import { judgedIndexes, LIVE_PICTURE_GATE, passesGate, type Verdict } from '../../domain/live-picture/judge.js';
import { nearestExamples, type LibraryExample, type WriteSample } from '../../domain/live-picture/request.js';
import {
  addUsage,
  NO_SPEND,
  type CheckProgram,
  type JudgeProgram,
  type Shot,
  type Usage,
  type WriteProgram,
  type WriterAnswer,
} from './types.js';

/**
 * The live code generator's loop (#895, D-480), ported from the round-6 prototype (`gen3.mjs`): `best` independent attempts for one picture, each
 * a first answer and up to `rounds` repairs sent back with the checker's exact fault lines; every attempt that ends clean is judged from its
 * screenshots by the strict judge, and the best total wins if it reaches the gate. Pure orchestration over three ports (write, check, judge) so
 * the tests run it with fakes and no model.
 *
 * Failure rules. A model call that comes back unusable ends that attempt (a repair of nothing is not sent); a cap that is used up, or an outcome that
 * may have been paid for and must not be resent, ends every attempt (`stopped`). The checker is run one program at a time: it starts a browser. A
 * checker that cannot run at all (no Chrome) is the operator's to find first (`preflight`), so it throws and nothing here swallows it.
 */

export const DEFAULT_BEST = 3;
export const DEFAULT_ROUNDS = 2;
/** The most attempts and repair rounds a command may ask for: a bound on what one command can spend. */
export const MAX_BEST = 5;
export const MAX_ROUNDS = 4;

export interface MakeOptions {
  readonly best: number;
  readonly rounds: number;
}

export interface MakeDependencies {
  readonly write: WriteProgram;
  readonly check: CheckProgram;
  readonly judge: JudgeProgram;
  readonly library: readonly LibraryExample[];
  /** A short line for the operator's terminal as the work goes (never a program). */
  readonly progress?: ((line: string) => void) | undefined;
}

/** What happened in one request to the writer and the check that followed. */
export interface RoundReport {
  readonly round: number;
  /** `checked` (the program ran in Chrome), `program_check` (refused before it ran), or the code of a call that gave nothing. */
  readonly result: string;
  readonly faults: number;
  readonly kinds: Readonly<Record<string, number>>;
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
  readonly round: number;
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

export interface MakeResult {
  readonly decision: Decision;
  /** The decision in plain words, for the operator. */
  readonly why: string;
  readonly gate: number;
  readonly winner?: Winner | undefined;
  readonly attempts: readonly AttemptReport[];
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
export function boundedOptions(options: MakeOptions): MakeOptions {
  return {
    best: Math.min(MAX_BEST, Math.max(1, Math.trunc(options.best))),
    rounds: Math.min(MAX_ROUNDS, Math.max(0, Math.trunc(options.rounds))),
  };
}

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

  // The checker starts a browser: one program at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run;
  };

  const attemptOf = async (attempt: number): Promise<{ report: AttemptReport; best: Candidate | undefined }> => {
    const rounds: RoundReport[] = [];
    let best: Candidate | undefined;
    let previous: { readonly answer: WriterAnswer; readonly faults: readonly Fault[] } | undefined;
    for (let round = 0; round <= options.rounds; round += 1) {
      if (stoppedBy !== undefined || signal.aborted) break;
      const request = {
        sample,
        examples,
        repair:
          previous === undefined
            ? undefined
            : { previous: previous.answer, faultLines: repairLines(previous.faults, paragraphStates) },
        attempt,
        round,
      };
      say(`attempt ${String(attempt + 1)} round ${String(round)}: writing`);
      let written = await deps.write(request, signal);
      // The prototype's one retry when nothing usable came back at the start (a dropped answer): a new run, the same request.
      if (written.kind === 'failed' && round === 0 && !written.stop && !signal.aborted) {
        writer = addUsage(writer, written.usage);
        written = await deps.write(request, signal);
      }
      writer = addUsage(writer, written.usage);
      if (written.kind === 'failed') {
        rounds.push({ round, result: written.code, faults: 0, kinds: {} });
        if (written.stop) stop(written.code);
        break;
      }
      const code = written.answer.code;
      const refused = checkLiveProgram(code);
      let faults: readonly Fault[];
      let shots: readonly Shot[] = [];
      let height: number | undefined;
      let millis: number | undefined;
      if (!refused.ok) {
        faults = faultsOfProgramCheck(refused.reasons);
      } else {
        say(`attempt ${String(attempt + 1)} round ${String(round)}: checking`);
        let checked: Awaited<ReturnType<CheckProgram>>;
        try {
          checked = await serial(() => deps.check({ program: code, states, seed, shots: true }, signal));
        } catch (error) {
          // The checker could not run (the operator's preflight is meant to catch this first): nothing more is sent to the writer.
          say(`checker failed: ${error instanceof Error ? error.name : 'error'}`);
          rounds.push({ round, result: 'checker_failed', faults: 0, kinds: {} });
          stop('checker_failed');
          break;
        }
        faults = checked.faults;
        shots = checked.shots;
        height = checked.height;
        millis = checked.millis;
      }
      rounds.push({
        round,
        result: refused.ok ? 'checked' : 'program_check',
        faults: faults.length,
        kinds: countByKind(faults),
        lines: code.split('\n').length,
        ...(millis === undefined ? {} : { millis }),
      });
      say(`attempt ${String(attempt + 1)} round ${String(round)}: ${String(faults.length)} faults`);
      const candidate: Candidate = { round, answer: written.answer, faults, shots, height };
      if (better(candidate, best)) best = candidate;
      if (faults.length === 0) break;
      previous = { answer: written.answer, faults };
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

  const made = await Promise.all(Array.from({ length: options.best }, (_, attempt) => attemptOf(attempt)));

  // Every clean attempt is judged from its screenshots (light scheme, one per paragraph, at most eight).
  const judged = await Promise.all(
    made.map(async ({ report, best }) => {
      if (best === undefined || !report.clean || stoppedBy !== undefined || signal.aborted) return { report, best };
      const paragraphShots = best.shots.filter((shot) => paragraphStates.has(shot.state));
      const chosen = judgedIndexes(paragraphShots.length).map((index) => paragraphShots[index] as Shot);
      if (chosen.length === 0) return { report: { ...report, notJudged: 'no_screenshots' }, best };
      say(`attempt ${String(report.attempt + 1)}: judging`);
      const outcome = await deps.judge(
        {
          sample,
          attempt: report.attempt,
          pictures: chosen.map((shot) => ({
            label: `Paragraph ${String(shot.state + 1)}`,
            paragraph: sample.steps[shot.state]?.paragraph ?? '',
            shot,
          })),
        },
        signal,
      );
      judgeSpend = addUsage(judgeSpend, outcome.usage);
      if (outcome.kind === 'not_judged') {
        if (outcome.stop) stop(outcome.code);
        return { report: { ...report, notJudged: outcome.code }, best };
      }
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
  const base = {
    gate: LIVE_PICTURE_GATE,
    attempts,
    writer,
    judge: judgeSpend,
    exampleKeys: examples.map((e) => e.key),
  };
  const scored = judged.flatMap((entry) =>
    entry.best !== undefined && entry.report.judged !== undefined ? [{ entry, judged: entry.report.judged }] : [],
  );
  // Best total wins; a tie goes to the earlier attempt.
  scored.sort((a, b) => b.judged.total - a.judged.total || a.entry.report.attempt - b.entry.report.attempt);
  const top = scored[0];
  if (top?.entry.best !== undefined) {
    const { best, report } = top.entry;
    const verdict: Verdict = { scores: top.judged.scores, total: top.judged.total, fixes: top.judged.fixes };
    const winner: Winner = {
      attempt: report.attempt,
      round: best.round,
      answer: best.answer,
      verdict,
      height: best.height,
    };
    if (passesGate(verdict.total))
      return {
        ...base,
        decision: 'store',
        why: `attempt ${String(report.attempt + 1)} scored ${String(verdict.total)} of 10, at or above the gate of ${String(LIVE_PICTURE_GATE)}`,
        winner,
        stoppedBy,
      };
    return {
      ...base,
      decision: 'below_gate',
      why: `the best judged total was ${String(verdict.total)} of 10, below the gate of ${String(LIVE_PICTURE_GATE)}: the fixed picture stays`,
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
  return {
    ...base,
    decision: 'no_clean_attempt',
    why: Number.isFinite(fewest)
      ? `no attempt passed the checker (the fewest faults left: ${String(fewest)}): the fixed picture stays`
      : 'no attempt gave a usable program: the fixed picture stays',
  };
}
