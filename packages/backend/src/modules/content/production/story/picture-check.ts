import type { Fault } from '@knowscroll/scroll-model/admission';
import { describeStaging, type Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import type { StageWriterInput } from './stage-writer.js';
import { readJsonReply, type StepRequest, type StepResult } from './step.js';

/**
 * Pictures are checked by looking. One model sees them without knowing the story and says what it sees; another compares that with the
 * text. Whoever knows the story sees what was meant, so the two must not be the same question.
 */
export const PICTURE_CHECK_VERSION = 'picture-check.v1';

/** The picture of one paragraph as a reader sees it, without a word of the text. */
export interface Still {
  readonly paragraph: string;
  readonly jpeg: string;
}
export interface LookRequest extends StepRequest {
  readonly stills: readonly Still[];
}

const Seen = z.record(z.string(), z.object({ see: z.string(), unclear: z.string().default('') }));
export type Seen = z.infer<typeof Seen>;

export const askWhatIsSeen = (stills: readonly Still[]): LookRequest => ({
  system: `You see pictures from a phone app, one for each moment of a story you do not know. They are linocuts: black shapes with cut lines, few colours, one yellow thing.
For each picture say what an ordinary person sees at first glance, before thinking:
- "see": one plain sentence: which things and people, and what is happening. Name the kind of thing exactly as it looks (a sailing ship, a steam ship of 1900, an alarm clock, a pocket watch), and whether it is whole, broken, lit, open.
- "unclear": what you cannot recognise, or parts that lie on top of each other, or that are cut off or too small to tell; "" when all is clear.
Do not guess a story. Do not be kind. A shape you can only call "a shape" or "an abstract form" is unclear.
Answer with one JSON object and nothing else: {"<name of the picture>": {"see": "...", "unclear": "..."}}`,
  user: 'Look at these pictures.',
  stills,
});

/** What was seen in these stills, by paragraph, or null when one of them got no answer. A model may call "p7" "Picture p7". */
export function readSeen(reply: string, stills: readonly Still[]): Seen | null {
  const json = readJsonReply(reply);
  const read = Seen.safeParse(json.ok ? json.value : null);
  if (!read.success) return null;
  const named = new Map(Object.entries(read.data).map(([name, saw]) => [name.split(/\s+/).at(-1), saw]));
  const seen: Record<string, Seen[string]> = {};
  for (const { paragraph } of stills) {
    const saw = named.get(paragraph);
    if (saw === undefined) return null;
    seen[paragraph] = saw;
  }
  return seen;
}

export const VERDICTS = ['good', 'weak', 'false', 'unreadable'] as const;
const Verdict = z.object({ verdict: z.enum(VERDICTS), why: z.string().default(''), do: z.string().default('') });
export type Verdict = z.infer<typeof Verdict>;
export type Verdicts = Readonly<Record<string, Verdict>>;

const COMPARE = `You check the pictures of a short true story on a phone. For each paragraph you get its words, what the picture was meant to show, and what a stranger saw in it who did not know the story.
Give each picture one verdict:
- "good": the stranger saw what the paragraph tells, or something plainly right for it.
- "weak": true, but beside the point, nearly empty, or the same as the picture before although something new is told.
- "false": who believes the picture believes something wrong: a thing of the wrong century or of the wrong kind, a broken thing that was not broken, a wrong number, somebody doing what they did not do, a mechanism that works another way, a label or a sign that says what the picture or the paragraph does not.
- "unreadable": the stranger could not tell what the main thing is.
What is never a fault:
- the style: people are plain black figures without faces, sizes may be told large, a setting may be simple;
- how many people or things there are, unless the paragraph itself says a number and the picture shows clearly another;
- another word for the same thing, or a name the stranger could not know;
- something the paragraph tells that a picture beside it cannot hold too: one picture shows one thing.
For all but "good" say in "why" what is wrong, in one short sentence, and in "do" what to show instead, in one short sentence: things, people, places and what they do, never words, labels or symbols.
Answer with one JSON object and nothing else: {"p1": {"verdict": "good"}, "p2": {"verdict": "false", "why": "...", "do": "..."}}`;

export function askWhetherRight(input: StageWriterInput, staging: Staging, seen: Seen): StepRequest {
  const meant = describeStaging(staging);
  const lines = input.paragraphs.flatMap(({ id, text }) => {
    const saw = seen[id];
    if (saw === undefined) return [];
    const unclear = saw.unclear === '' ? '' : ` UNCLEAR: ${saw.unclear}`;
    return [`${id}\n  words: ${text}\n  meant: ${meant[id] ?? ''}\n  seen: ${saw.see}${unclear}`];
  });
  return { system: COMPARE, user: `${input.title}\n\n${lines.join('\n')}` };
}

export function readVerdicts(reply: string, seen: Seen): StepResult<Verdicts> {
  const json = readJsonReply(reply);
  if (!json.ok) return json;
  const verdicts = z.record(z.string(), Verdict).safeParse(json.value);
  const missing = Object.keys(seen).filter((id) => !verdicts.success || verdicts.data[id] === undefined);
  if (verdicts.success && missing.length === 0) return { ok: true, value: verdicts.data };
  return { ok: false, faults: [{ at: missing.join(', '), problem: 'this picture has no verdict' }] };
}

const countOf = (verdicts: Verdicts, ...kinds: readonly Verdict['verdict'][]): number =>
  Object.values(verdicts).filter(({ verdict }) => kinds.includes(verdict)).length;

/** The rule a Scroll is shown by: nothing false, nothing unreadable, and at most two weak pictures. */
const WEAK_ALLOWED = 2;
export const arePublishable = (verdicts: Verdicts): boolean =>
  countOf(verdicts, 'false', 'unreadable') === 0 && countOf(verdicts, 'weak') <= WEAK_ALLOWED;
/** Smaller is better: of two stagings the one with fewer false pictures is kept, whatever else changed. */
export const badness = (verdicts: Verdicts): number =>
  countOf(verdicts, 'false', 'unreadable') * 10 + countOf(verdicts, 'weak');

/** What the eye found, in the words and at the places a repair understands. */
export function pictureFaults(staging: Staging, seen: Seen, verdicts: Verdicts): readonly Fault[] {
  return staging.stages.flatMap((stage, index) =>
    stage.beats.flatMap(({ p }, beat): readonly Fault[] => {
      const found = verdicts[p];
      if (found === undefined || found.verdict === 'good') return [];
      const saw = seen[p]?.see ?? '';
      return [
        {
          at: `stages.${String(index)}.beats.${String(beat)} (${p})`,
          problem: `${found.verdict}. Somebody who does not know the story saw: "${saw}" ${found.why} Better: ${found.do}`,
        },
      ];
    }),
  );
}
