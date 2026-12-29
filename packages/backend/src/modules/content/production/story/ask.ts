import type { Fault } from '@knowscroll/scroll-model/admission';
import type { StepRequest, StepResult } from './step.js';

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
  readonly read: (reply: string) => StepResult<Value> | Promise<StepResult<Value>>;
  readonly mend: (reply: string, faults: readonly Fault[]) => StepRequest;
  /** Lays a repair that sends only what changed over the whole answer; without it a repair is a whole answer. */
  readonly lay?: (before: string, repair: string) => string;
  /** The answer this question already repairs: its reply is laid over that. */
  readonly over?: string;
}
/** What the question came to, and the whole answer it was read from: a later repair is laid over that. */
export interface Answered<Value> {
  readonly answer: string;
  readonly result: StepResult<Value>;
}

/** A check that nobody could read, after its repairs. It proves nothing, so whatever was to be checked must not go on as if it were right. */
export class NoVerdict extends Error {}

/** How many questions the making may still ask. A story has a bound, so that none can go on for ever. */
export type QuestionsLeft = () => number;
/** What a step may need in the worst case. With fewer left it does not begin, and the story goes on as it is: a finished one is not thrown away at the bound. */
export const ROOM = { pictures: 60, lastHand: 30, joined: 10 } as const;

/** One question with at most two repairs. */
export async function askOnce<Value>(ask: Ask, step: Mendable<Value>): Promise<Answered<Value>> {
  const { name, request, read, mend, lay, over } = step;
  const laid = (before: string | undefined, reply: string): string =>
    lay === undefined || before === undefined ? reply : lay(before, reply);
  let answer = laid(over, await ask(name, request));
  let result = await read(answer);
  for (const again of ['mended', 'mended-again']) {
    if (result.ok) break;
    answer = laid(answer, await ask(`${name}-${again}`, mend(answer, result.faults)));
    result = await read(answer);
  }
  return { answer, result };
}
