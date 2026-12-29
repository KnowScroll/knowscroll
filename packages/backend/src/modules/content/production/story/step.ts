import type { Fault } from '@knowscroll/scroll-model/admission';

/** What a model is asked in one step of making a Scroll. The research is data and stands in `user`; `system` holds only rules. */
export interface StepRequest {
  readonly system: string;
  readonly user: string;
  /** Whether the answer is one JSON object, or words as they stand: a program, or what somebody sees in a picture. */
  readonly reply: 'json' | 'words';
}

/** What one reply came to: the typed result, or what is wrong with it, said so that one repair can put it right. */
export type StepResult<Value> =
  { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly faults: readonly Fault[] };

/** The one JSON object of a reply. A model that wraps it in a fence or a sentence is still understood; anything else is a fault. */
export function readJsonReply(text: string): StepResult<unknown> {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return { ok: false, faults: [{ at: '', problem: 'the answer holds no JSON object' }] };
  try {
    return { ok: true, value: JSON.parse(text.slice(from, to + 1)) as unknown };
  } catch (error) {
    const said = error instanceof Error ? error.message : 'unreadable';
    return { ok: false, faults: [{ at: '', problem: `the answer is not valid JSON: ${said}` }] };
  }
}

/** The faults as lines of a repair request. */
export const faultLines = (faults: readonly Fault[]): string =>
  faults
    .map(({ at, problem, choices }) => {
      const where = at === '' ? 'the whole answer' : at;
      return `- ${where}: ${problem}${choices === undefined || choices.length === 0 ? '' : `. Choose from: ${choices.join(', ')}`}`;
    })
    .join('\n');
