import type { Fault } from '@knowscroll/scroll-model/admission';
import { readJsonReply, type StepRequest, type StepResult } from './step.js';

/**
 * Asks a model one question. Whoever gives it may keep every reply by the name of its step, so that a run that broke off goes on where it
 * stopped.
 */
export type Ask = (step: string, request: StepRequest) => Promise<string>;

/** The step that could not be put right, and what stayed wrong. */
export interface Unfinished {
  readonly kind: 'failed';
  readonly step: string;
  readonly faults: readonly Fault[];
}
export const failed = (step: string, faults: readonly Fault[]): Unfinished => ({ kind: 'failed', step, faults });

export interface Mendable<Value> {
  readonly name: string;
  readonly request: StepRequest;
  /** Reading a drawing program means running it, and that takes a while. */
  readonly read: (answer: string) => StepResult<Value> | Promise<StepResult<Value>>;
  /** What a wrong answer will still do for, once nobody is asked to put it right any more. Without it, nothing. */
  readonly settle?: (answer: string) => StepResult<Value>;
  readonly mend: (reply: string, faults: readonly Fault[]) => StepRequest;
  /** Lays a repair that sends only what changed over the whole answer; without it a repair is a whole answer. */
  readonly lay?: (before: string, repair: string) => string;
  /** The answer this question already repairs: its reply is laid over that. */
  readonly over?: string;
  readonly repairs?: readonly string[];
}
/** What the question came to, and the whole answer it was read from: a later repair is laid over that. */
export interface Answered<Value> {
  readonly answer: string;
  readonly result: StepResult<Value>;
}

/** A check that nobody could read, after its repairs. It proves nothing, so whatever was to be checked must not go on as if it were right. */
export class NoVerdict extends Error {}
/** The story may ask no more questions. Whatever it has by now has to do. */
export class BoundReached extends NoVerdict {}

/** What was there before this step had its verdicts. A check that nobody can read is no reason to lose it. */
export async function orAsBefore<Value>(before: Value, step: () => Promise<Value>): Promise<Value> {
  try {
    return await step();
  } catch (error) {
    if (error instanceof NoVerdict) return before;
    throw error;
  }
}

/** How many questions the making may still ask. A story has a bound, so that none can go on for ever. */
export type QuestionsLeft = () => number;
/** What a step mostly needs. With fewer left it does not begin. One that needs more meets the bound on its way, and the story goes on as it was before. */
export const ROOM = { pictures: 60, lastHand: 30, joined: 10 } as const;

const REPAIRS = ['mended', 'mended-again'] as const;
/** For an answer that the whole story depends on: two more questions cost less than all that were asked before it. */
export const MORE_REPAIRS = [...REPAIRS, 'mended-third', 'mended-last'] as const;

/**
 * The answers to questions that are asked at once. It waits for all of them, also when one has failed: nothing may still be asked when the
 * story goes on without them. That the machine stopped is told before that a check could not be read.
 */
export async function allOf<Asked extends readonly unknown[] | []>(asked: Asked) {
  const ends = await Promise.allSettled(asked);
  const stopped = ends.findIndex((end) => end.status === 'rejected' && !(end.reason instanceof NoVerdict));
  if (stopped >= 0) await asked[stopped];
  return Promise.all(asked);
}

/** One question, and its repairs. */
export async function askOnce<Value>(ask: Ask, step: Mendable<Value>): Promise<Answered<Value>> {
  const { name, request, read, settle, mend, lay, over, repairs = REPAIRS } = step;
  const answers: string[] = [];
  let asked = request;
  let faults: readonly Fault[] = [{ at: '', problem: 'no answer could be read' }];
  for (const again of ['', ...repairs]) {
    const reply = await ask(again === '' ? name : `${name}-${again}`, asked);
    // Whoever sends only what changed cannot do so over an answer that is none. So that one is dropped, and the same is asked again.
    if (lay !== undefined && !readJsonReply(reply).ok) continue;
    const before = answers.at(-1) ?? over;
    const answer = lay === undefined || before === undefined ? reply : lay(before, reply);
    const result = await read(answer);
    if (result.ok) return { answer, result };
    answers.push(answer);
    faults = result.faults;
    asked = mend(answer, faults);
  }
  for (const answer of answers.toReversed()) {
    const result = settle?.(answer);
    if (result?.ok === true) return { answer, result };
  }
  return { answer: answers.at(-1) ?? '', result: { ok: false, faults } };
}
