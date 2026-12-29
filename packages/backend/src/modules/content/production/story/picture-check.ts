import type { Fault } from '@knowscroll/scroll-model/admission';
import { castOfPictures, describeStaging, PLACES, type PlaceEntry, type Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { wordsOfPage } from './pages.js';
import type { StageWriterInput } from './stage-writer.js';
import { readJsonReply, type StepRequest, type StepResult } from './step.js';

/**
 * Whether the pictures fit the words. The things of the library are drawn by us: what stands on the stage is known, and only has to be
 * right for its paragraph. What a model built itself, a sketch or a drawing of its own, is looked at by somebody who does not know the
 * story, because nobody else can say whether it can be recognised.
 */
export const PICTURE_CHECK_VERSION = 'picture-check.v5';

/** The picture of one paragraph as a reader sees it, without a word of the text. */
export interface Still {
  readonly paragraph: string;
  readonly jpeg: string;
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

export const VERDICTS = ['good', 'weak', 'false', 'unreadable'] as const;
export const Verdict = z.object({ verdict: z.enum(VERDICTS), why: z.string().default(''), do: z.string().default('') });
export type Verdict = z.infer<typeof Verdict>;
export type Verdicts = Readonly<Record<string, Verdict>>;

const COMPARE = `You check the pictures of a short true story on a phone, a picture book with one picture for each page. For each page you get its "words", what was "asked" of its picture when that is known, and what the picture shows.
- "shown" comes from a library of good drawings: it is exactly that, and nobody mistakes it. Ask only whether it is the right thing to show here.
- "meant" and "seen" stand together when the picture was built for this story. "meant" is what it should be. "seen" is what a stranger made of it who does not know the story. They often have the wrong name for a thing, so go by the form they describe. "A box that hangs from a wheel in a tall frame" has the form of a lift: good. "A board with a block, a coil and two bars" has the form of nothing: unreadable, however well it was meant.
Give each picture one verdict:
- "good": it shows what was asked, or the same moment in another way that is as plain: the people it needs are there, they do what they do, and the thing they do it with is there.
- "weak": true, but beside the point; or what was asked for is missing and something general stands in its place, such as a person who only stands there; or the thing that counts is one of many small ones; or it is the same as the picture before.
- "false": who believes the picture believes something wrong: a thing of the wrong century or of the wrong kind, a thing that is only a bit like the one the text tells of (a kettle for a geyser, a small sailing boat for a ship of the navy, a blood vessel for the body of a starfish), things that go the wrong way, a broken thing that was not broken, a wrong number, somebody doing what they did not do, a mechanism that works another way, people of the street for experts, judges or explorers, a thing that is broken, full or gone before the page says so, a label or a sign that says what the picture or the page does not, a village behind something that lay in the wild, a thing that is back in the state it had before although nothing on the pages undid it; on a map, a place that lies in the wrong direction from another one: compare it with the real world.
- "unreadable": only for a picture with "seen": nobody could tell what the main thing is.
What is never a fault:
- the style: people are plain black figures without faces, sizes may be told large;
- the setting: a hall, a court house or a plain room can be any building, office or committee;
- how many people or things there are, unless the page itself says a number and the picture shows clearly another;
- another word for the same thing;
- something the page tells that a picture cannot hold too: one picture shows one thing.
For all but "good" say in "why" what is wrong, in one short sentence, and in "do" what to show instead, in one short sentence: things, people, places and what they do, never words, labels or symbols.
Answer with one JSON object and nothing else: {"<id of the page>": {"verdict": "good"}, "<id of the next>": {"verdict": "false", "why": "...", "do": "..."}}`;

/**
 * The verdicts, and what code sees better than a model: a picture that holds the same things in the same place as one before it tells the
 * reader nothing new, however well it fits its page. Only the first picture may come again, in the second half: many a story comes back to where it began.
 */
export function withRepeats(staging: Staging, verdicts: Verdicts): Verdicts {
  const firstWith = new Map<string, string>();
  const beats = staging.stages.flatMap((stage) => stage.beats.map(({ p }) => p));
  const comesBack = (id: string, before: string): boolean =>
    before === beats[0] && beats.indexOf(id) >= beats.length / 2;
  const repeats = Object.entries(castOfPictures(staging)).flatMap(([id, cast]): [string, Verdict][] => {
    const before = firstWith.get(cast);
    if (before === undefined) firstWith.set(cast, id);
    return before === undefined || comesBack(id, before) || verdicts[id]?.verdict !== 'good'
      ? []
      : [
          [
            id,
            {
              verdict: 'weak',
              why: `It is the picture of ${before} again: ${cast}.`,
              do: 'Show the one thing that this page tells of and no page before it, or let the thing change its state.',
            },
          ],
        ];
  });
  return { ...verdicts, ...Object.fromEntries(repeats) };
}

/** What stands in the backdrop of each picture. It is no part of what a reader hears, but a church behind a geyser is part of what they see. */
const behindIn = (staging: Staging): Readonly<Record<string, string>> =>
  Object.fromEntries(
    staging.stages.flatMap((stage) => {
      if (stage.kind !== 'scene') return [];
      const { behind }: PlaceEntry = PLACES[stage.place];
      return behind === undefined ? [] : stage.beats.map(({ p }) => [p, ` In the backdrop: ${behind}.`]);
    }),
  );

/** Compares the pictures of these pages with their words. `seen` holds what a stranger saw in the ones a model built. */
export function askWhetherRight(
  input: StageWriterInput,
  staging: Staging,
  asked: readonly string[],
  seen: Seen,
): StepRequest {
  const told = describeStaging(staging);
  const behind = behindIn(staging);
  const lines = input.pages.flatMap((page) => {
    const { id } = page;
    if (!asked.includes(id)) return [];
    const saw = seen[id];
    const wanted = `${id}\n  words: ${wordsOfPage(page)}${page.see === '' ? '' : `\n  asked: ${page.see}`}`;
    if (saw === undefined) return [`${wanted}\n  shown: ${told[id] ?? ''}${behind[id] ?? ''}`];
    const unclear = saw.unclear === '' ? '' : ` UNCLEAR: ${saw.unclear}`;
    return [`${wanted}\n  meant: ${told[id] ?? ''}\n  seen: ${saw.see}${unclear}`];
  });
  return {
    system: COMPARE,
    reply: 'json',
    user: `${input.title}\n\n${lines.join('\n')}\n\nOne verdict for each of: ${asked.join(', ')}.`,
  };
}

export function readVerdicts(reply: string, asked: readonly string[]): StepResult<Verdicts> {
  const json = readJsonReply(reply);
  if (!json.ok) return json;
  const verdicts = z.record(z.string(), Verdict).safeParse(json.value);
  const missing = asked.filter((id) => !verdicts.success || verdicts.data[id] === undefined);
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
