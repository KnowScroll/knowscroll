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

/** The brackets that a long answer forgot to close at its end. */
function unclosed(json: string): string {
  const open: string[] = [];
  for (const [sign] of json.replaceAll(/"(?:[^"\\]|\\.)*"/gu, '""').matchAll(/[{}[\]]/gu)) {
    if (sign === '{') open.unshift('}');
    else if (sign === '[') open.unshift(']');
    else if (sign === open[0]) open.shift();
    else return '';
  }
  return open.join('');
}

/** Every text as a Scroll may hold it: one line, without spaces at its ends, its letters written in the one usual way. */
function tidyTexts(value: unknown): unknown {
  if (typeof value === 'string')
    return value
      .replace(/\p{Cs}/gu, '')
      .normalize('NFC')
      .replace(/[\p{Cc}\s]+/gu, ' ')
      .trim();
  if (Array.isArray(value)) return value.map(tidyTexts);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, tidyTexts(each)]));
}

/** The one JSON object of a reply. A model that wraps it in a fence or a sentence is still understood; anything else is a fault. */
export function readJsonReply(text: string): StepResult<unknown> {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return { ok: false, faults: [{ at: '', problem: 'the answer holds no JSON object' }] };
  const json = text.slice(from, to + 1);
  try {
    return { ok: true, value: tidyTexts(JSON.parse(`${json}${unclosed(json)}`)) };
  } catch (error) {
    const said = error instanceof Error ? error.message : 'unreadable';
    return { ok: false, faults: [{ at: '', problem: `the answer is not valid JSON: ${said}` }] };
  }
}

/** The same question with the answer it got and what is wrong with that. `how` says what to send now. */
export const askedAgain = (first: StepRequest, before: string, faults: readonly Fault[], how: string): StepRequest => ({
  ...first,
  user: `${first.user}\n\nYOUR ANSWER\n${before}\n\nWHAT IS WRONG WITH IT\n${faultLines(faults)}\n\n${how}`,
});

/** The faults as lines of a repair request. */
export const faultLines = (faults: readonly Fault[]): string =>
  faults
    .map(({ at, problem, choices }) => {
      const where = at === '' ? 'the whole answer' : at;
      return `- ${where}: ${problem}${choices === undefined || choices.length === 0 ? '' : `. Choose from: ${choices.join(', ')}`}`;
    })
    .join('\n');
