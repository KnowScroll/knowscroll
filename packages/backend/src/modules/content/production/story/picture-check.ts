import type { Fault } from '@knowscroll/scroll-model/admission';
import { BACKDROPS } from '@knowscroll/scroll-model/producer';
import { castOfPictures, describeStaging, type Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { READER_RULES, type Reader } from './picture-readers.js';
import type { StoryToShow } from './stage-writer.js';
import { readJsonReply, type StepRequest, type StepResult } from './step.js';

/**
 * Whether the pictures fit the words. The things of the library are drawn by us: what stands on the stage is known, and only has to be
 * right for its paragraph. What a model built itself, a sketch or a drawing of its own, is looked at by somebody who does not know the
 * story, because nobody else can say whether it can be recognised.
 */
export const PICTURE_CHECK_VERSION = 'picture-check.v11';

/** The picture of one paragraph as a reader sees it, without a word of the text. */
export interface Still {
  readonly paragraph: string;
  readonly jpeg: string;
  /** The hash of what was drawn. It is the name of the picture: a browser does not paint every photograph of it the same twice. */
  readonly drawing: string;
}
export interface LookRequest extends StepRequest {
  readonly stills: readonly Still[];
}

/** What somebody without the text saw in each picture, and what they could not make out. */
export type Seen = Readonly<Record<string, { readonly see: string; readonly unclear: string }>>;

export const askWhatIsSeen = (stills: readonly Still[]): LookRequest => ({
  reply: 'words',
  system: `You see pictures from a phone app, one for each moment of a story you do not know. They are linocuts: black shapes with cut lines, few colours, one yellow thing.
For each picture say what an ordinary person sees at first glance, before thinking:
- What you see: one plain sentence: which things and people, and what is happening. Name the kind of thing exactly as it looks (a sailing ship, a steam ship of 1900, an alarm clock, a pocket watch), and whether it is whole, broken, lit, open.
- What is unclear: what you cannot recognise, or parts that lie on top of each other, or that are cut off or too small to tell; "nothing" when all is clear.
Do not guess a story. Do not be kind. A shape you can only call "a shape" or "an abstract form" is unclear.
Answer with one line for each picture and nothing else, in three parts with a stroke between them:
<name of the picture> | <what you see> | <what is unclear>`,
  user: 'Look at these pictures.',
  stills,
});

/**
 * What was seen in these stills, by paragraph, or null when one of them got no line. The answer is lines and not JSON, because the model
 * that sees loses its brackets. It may call "p7" "Picture p7".
 */
export function readSeen(reply: string, stills: readonly Still[]): Seen | null {
  const seen: Record<string, Seen[string]> = {};
  for (const line of reply.split('\n')) {
    const [name = '', see = '', unclear = ''] = line.split('|').map((part) => part.trim());
    const paragraph = /p\d+/u.exec(name)?.[0];
    if (!stills.some((still) => still.paragraph === paragraph) || paragraph === undefined || see === '') continue;
    seen[paragraph] = { see, unclear: /^(nothing|none)?\.?$/iu.test(unclear) ? '' : unclear };
  }
  return stills.every(({ paragraph }) => paragraph in seen) ? seen : null;
}

/** The paragraphs whose pictures hold something that a model built itself. */
export function builtByModel(staging: Staging): ReadonlySet<string> {
  const drawnIn = (stage: Staging['stages'][number]): boolean =>
    stage.kind === 'sketch' ||
    (stage.kind === 'scene' && Object.values(stage.things).some((thing) => 'drawn' in thing));
  return new Set(staging.stages.filter(drawnIn).flatMap((stage) => stage.beats.map(({ p }) => p)));
}

/** From the best to the worst. */
export const VERDICTS = ['good', 'weak', 'false', 'unreadable'] as const;
export const Verdict = z.object({ verdict: z.enum(VERDICTS), why: z.string().default(''), do: z.string().default('') });
export type Verdict = z.infer<typeof Verdict>;
export type Verdicts = Readonly<Record<string, Verdict>>;

const hardness = (verdict: Verdict | undefined): number =>
  verdict === undefined ? -1 : VERDICTS.indexOf(verdict.verdict);
export const isHarder = (one: Verdict | undefined, other: Verdict | undefined): boolean =>
  hardness(one) > hardness(other);
/** Picture by picture the harder of two verdicts. */
export const worseOf = (one: Verdicts, other: Verdicts): Verdicts => ({
  ...one,
  ...Object.fromEntries(Object.entries(other).filter(([id, verdict]) => isHarder(verdict, one[id]))),
});

/** The pictures that stay from the page before, and the page they were drawn for. */
const heldIn = (staging: Staging): readonly (readonly [string, string])[] =>
  staging.stages.flatMap((stage) => {
    if (stage.kind !== 'scene') return [];
    let shown = '';
    return stage.beats.flatMap(({ p, shot }) => {
      if (shot === 'hold') return [[p, shown] as const];
      if (shot !== 'quote') shown = p;
      return [];
    });
  });

const AGAIN = 'Show the one thing that this page tells of and no page before it, or let the thing change its state.';
/**
 * The verdicts, and what code sees better than a model: a picture that holds the same things in the same place as one before it tells the
 * reader nothing new, however well it fits its page. Only the first picture may come again, in the second half: many a story comes back to where it began.
 */
export function withRepeats(staging: Staging, verdicts: Verdicts): Verdicts {
  const firstWith = new Map<string, string>();
  const beats = staging.stages.flatMap((stage) => stage.beats.map(({ p }) => p));
  const comesBack = (id: string, before: string): boolean =>
    before === beats[0] && beats.indexOf(id) >= beats.length / 2;
  const repeats = Object.entries(castOfPictures(staging)).flatMap(([id, cast]) => {
    const before = firstWith.get(cast);
    if (before === undefined) firstWith.set(cast, id);
    return before === undefined || comesBack(id, before)
      ? []
      : [[id, `the picture of ${before} again: ${cast}`] as const];
  });
  const held = heldIn(staging).map(([id, before]) => [id, `the picture of ${before} again`] as const);
  const weak = [...repeats, ...held].flatMap(([id, what]): [string, Verdict][] =>
    verdicts[id]?.verdict === 'good' ? [[id, { verdict: 'weak', why: `It is ${what}.`, do: AGAIN }]] : [],
  );
  return { ...verdicts, ...Object.fromEntries(weak) };
}

/** What stands in the backdrop of each picture. It is no part of what a reader hears, but a church behind a geyser is part of what they see. */
const behindIn = (staging: Staging): Readonly<Record<string, string>> =>
  Object.fromEntries(
    staging.stages.flatMap((stage) => {
      if (stage.kind !== 'scene') return [];
      const behind = BACKDROPS[stage.place];
      return behind === undefined ? [] : stage.beats.map(({ p }) => [p, ` In the backdrop: ${behind}.`]);
    }),
  );

/** Asks one reader whether the pictures of these pages go with their words. `seen` holds what a stranger saw in the ones a model built. */
export function askWhetherRight(
  input: StoryToShow,
  staging: Staging,
  asked: readonly string[],
  seen: Seen,
  reader: Reader,
): StepRequest {
  const told = describeStaging(staging);
  const behind = behindIn(staging);
  const lines = input.pages.flatMap((page) => {
    const { id } = page;
    if (!asked.includes(id)) return [];
    const saw = seen[id];
    const wanted = `${id}\n  words: ${page.text}${page.see === '' ? '' : `\n  asked: ${page.see}`}`;
    if (saw === undefined) return [`${wanted}\n  shown: ${told[id] ?? ''}${behind[id] ?? ''}`];
    const unclear = saw.unclear === '' ? '' : ` UNCLEAR: ${saw.unclear}`;
    return [`${wanted}\n  meant: ${told[id] ?? ''}\n  seen: ${saw.see}${unclear}`];
  });
  return {
    system: READER_RULES[reader],
    reply: 'json',
    user: `${input.title}\n\n${lines.join('\n')}\n\nOne verdict for each of: ${asked.join(', ')}.`,
  };
}

export function readVerdicts(reply: string, asked: readonly string[]): StepResult<Verdicts> {
  const json = readJsonReply(reply);
  if (!json.ok) return json;
  // Whatever else the answer holds was not asked for, and must not change what is known about another picture.
  const all = z.record(z.string(), z.unknown()).safeParse(json.value);
  const verdicts = asked.flatMap((id) => {
    const verdict = Verdict.safeParse(all.success ? all.data[id] : undefined);
    return verdict.success ? [[id, verdict.data] as const] : [];
  });
  if (verdicts.length === asked.length) return { ok: true, value: Object.fromEntries(verdicts) };
  const told = new Set(verdicts.map(([id]) => id));
  const missing = asked.filter((id) => !told.has(id));
  return { ok: false, faults: [{ at: missing.join(', '), problem: 'this picture has no verdict' }] };
}

/** Nobody may see such a picture beside these words. A weak one only says too little. */
export const isWrong = ({ verdict }: Verdict): boolean => verdict === 'false' || verdict === 'unreadable';
export const isWeak = ({ verdict }: Verdict): boolean => verdict === 'weak';
const countOf = (verdicts: Verdicts, is: (verdict: Verdict) => boolean): number =>
  Object.values(verdicts).filter(is).length;

/** The rule a Scroll is shown by: nothing false, nothing unreadable, and at most two weak pictures. */
const WEAK_ALLOWED = 2;
/** How many weak pictures a story has beyond the ones it may have. */
export const weakBeyond = (verdicts: Verdicts): number => Math.max(0, countOf(verdicts, isWeak) - WEAK_ALLOWED);
export const arePublishable = (verdicts: Verdicts): boolean =>
  countOf(verdicts, isWrong) === 0 && weakBeyond(verdicts) === 0;
/** Smaller is better: of two stagings the one with fewer false pictures is kept, whatever else changed. */
export const badness = (verdicts: Verdicts): number => countOf(verdicts, isWrong) * 10 + countOf(verdicts, isWeak);

/** What the eye found, in the words and at the places a repair understands. */
export function pictureFaults(staging: Staging, seen: Seen, verdicts: Verdicts): readonly Fault[] {
  return staging.stages.flatMap((stage, index) =>
    stage.beats.flatMap(({ p }, beat): readonly Fault[] => {
      const found = verdicts[p];
      if (found === undefined || found.verdict === 'good') return [];
      const saw = seen[p] === undefined ? '' : ` Somebody who does not know the story saw: "${seen[p].see}"`;
      return [
        {
          at: `stages.${String(index)}.beats.${String(beat)} (${p})`,
          problem: `${found.verdict}.${saw} ${found.why} Better: ${found.do}`,
        },
      ];
    }),
  );
}
