import type { Fault } from '@knowscroll/scroll-model/admission';
import type { EvidencePassage } from '../evidence.js';
import { allOf, askOnce, NoVerdict, type Answered, type Ask } from './ask.js';
import { askExpertAgain, askForExpert, readExpert, together } from './expert-read.js';
import { askForFacts, askToMendFacts, factFaults, readFacts, sentencesOf, type Unproven } from './fact-check.js';
import type { StepResult } from './step.js';
import { askToMendWords, layWords, readWords, type StoryWriterInput, type WrittenStory } from './story-writer.js';
import { questionOfFault, withoutWrong, type Shorter } from './without-wrong.js';
import { isWhole, paragraphOfFault, wordFaults } from './word-faults.js';

interface Examined {
  readonly unproven: readonly Unproven[];
  readonly truth: readonly Fault[];
  readonly style: readonly Fault[];
}

/** An unreadable check proves nothing. */
function verdictOf(name: string, { result }: Answered<readonly Unproven[]>): readonly Unproven[] {
  if (result.ok) return result.value;
  throw new NoVerdict(`the ${name} check gave no verdict: ${result.faults.map(({ problem }) => problem).join('; ')}`);
}

/** Two readings of an expert find what one of them misses. */
const READINGS = ['one', 'two'] as const;

/** The whole research may prove a sentence, also a passage that the writer never saw. The three readings do not wait for each other. */
async function examine(ask: Ask, name: string, story: WrittenStory, input: StoryWriterInput): Promise<Examined> {
  const asked = { story, passages: input.passages };
  const facts = askOnce(ask, {
    name,
    request: askForFacts(asked),
    read: (reply) => readFacts(reply, asked),
    mend: (reply, faults) => askToMendFacts(asked, reply, faults),
  }).then((answered) => verdictOf(name, answered));
  const experts = READINGS.map(async (reading) => {
    const step = `expert-${reading}-${name}`;
    const answered = await askOnce(ask, {
      name: step,
      request: askForExpert(asked),
      read: (reply) => readExpert(reply, asked),
      mend: (reply, faults) => askExpertAgain(asked, reply, faults),
    });
    return verdictOf(step, answered);
  });
  const found = await allOf([facts, ...experts]);
  return { unproven: together(...found), ...wordFaults(story, input) };
}

/**
 * A model that is asked to mend two paragraphs likes to write all of them again, and brings new faults into the good ones. When every
 * fault lies in a paragraph, or in the title, the others stay as they were.
 */
function onlyMended(before: WrittenStory, after: WrittenStory, wrong: readonly Fault[]): WrittenStory {
  const places = new Set(wrong.map(paragraphOfFault));
  const inPlaces = wrong.every(
    (fault) =>
      paragraphOfFault(fault) !== null || questionOfFault(fault) !== null || fault.at === 'title' || fault.at === 'dek',
  );
  if (!inPlaces || before.paragraphs.length !== after.paragraphs.length) return after;
  return {
    ...after,
    paragraphs: after.paragraphs.map((paragraph, index) =>
      places.has(index) ? paragraph : (before.paragraphs[index] ?? paragraph),
    ),
  };
}

const FITTED = (name: string) => ({
  check: `facts-${name}`,
  afterCut: `facts-${name}-cut`,
  repairs: [{ mend: `mended-${name}`, check: `facts-${name}-last` }],
  styleToo: null,
  mayCutAnew: false,
});
/** Each repair is followed by a whole new check, because a repair can bring new faults. */
const ROUNDS = {
  /** The words as the editor left them. */
  edited: {
    check: 'facts',
    afterCut: 'facts-cut',
    repairs: [
      { mend: 'mended', check: 'facts-again' },
      { mend: 'mended-again', check: 'facts-last' },
      // A story that still has a wrong title or an empty line under it is lost whole, and that costs more than one repair more.
      { mend: 'mended-last', check: 'facts-end' },
    ],
    // A weak sentence is worth one repair, and no second one.
    styleToo: 'mended',
    mayCutAnew: true,
  },
  /** The words as they were fitted to the finished pictures: every paragraph has its place by now, and none may come. */
  fitted: FITTED('fitted'),
  /** The same once more, for the pages that did not fit yet. */
  refitted: FITTED('refitted'),
  /** And when some of these went, for the ones around them. */
  shortened: FITTED('shortened'),
} as const;

/** A story, and what is still wrong with it. */
export interface Judged {
  readonly story: WrittenStory;
  readonly unproven: readonly Unproven[];
  readonly truth: readonly Fault[];
}
/** The words after their repairs. */
export interface Proven extends Judged {
  /** Every sentence that a check refused on the way and that did not pass the last one: also those that a repair took out. */
  readonly refused: readonly Unproven[];
}

/**
 * Mends everything that is wrong at once: figures, copies, tone and sentences without proof. The whole research may prove a sentence.
 */
export async function mendUntilProven(
  ask: Ask,
  written: WrittenStory,
  input: StoryWriterInput,
  research: readonly EvidencePassage[],
  words: keyof typeof ROUNDS,
): Promise<Proven> {
  const { check, repairs, styleToo, mayCutAnew } = ROUNDS[words];
  const whole = { ...input, passages: research };
  let story = written;
  let found = await examine(ask, check, story, whole);
  let refused = found.unproven;
  for (const { mend, check } of repairs) {
    const wrong = [...found.truth, ...factFaults(found.unproven), ...(mend === styleToo ? found.style : [])];
    if (wrong.length === 0) break;
    const before = JSON.stringify(story);
    const mended = readWords(layWords(before, await ask(mend, askToMendWords(input, before, wrong))));
    if (!mended.ok) continue;
    const after = onlyMended(story, mended.value, wrong);
    const next = mayCutAnew ? after : underItsPictures(story, after);
    if (next === null) continue;
    story = next;
    found = await examine(ask, check, story, whole);
    refused = [...stillGone(refused, story), ...found.unproven];
  }
  return { story, unproven: found.unproven, truth: found.truth, refused };
}

/** The refused sentences that this story does not have any more. What stands in it was checked again. */
function stillGone(refused: readonly Unproven[], story: WrittenStory): readonly Unproven[] {
  const texts = new Set(sentencesOf(story).map(({ text }) => text));
  return refused.filter(({ sentence }) => !texts.has(sentence.text));
}

/** The pictures are finished, so a paragraph keeps what it lets us see, whatever the repair says of it. Null when paragraphs came or went. */
function underItsPictures(before: WrittenStory, after: WrittenStory): WrittenStory | null {
  if (before.paragraphs.length !== after.paragraphs.length) return null;
  const paragraphs = after.paragraphs.map((paragraph, index) => ({
    ...paragraph,
    see: before.paragraphs[index]?.see ?? paragraph.see,
  }));
  return { ...after, paragraphs };
}

/**
 * What is still untrue is cut out. It leaves a gap in the telling and is therefore the last thing to do. It fails when too little is left,
 * or when the title is wrong.
 */
export function cutToProven({ story, unproven, truth }: Judged): StepResult<Shorter> {
  const cut = withoutWrong(story, unproven, truth);
  if (cut !== null && isWhole(cut.story)) return { ok: true, value: cut };
  const tooShort: Fault = { at: 'paragraphs', problem: 'too little of the story is left' };
  return { ok: false, faults: [...truth, ...factFaults(unproven), tooShort] };
}

/** What is left after a cut, and what the reading of it refused, at the places the story had before the cut. */
export interface CutAndRead {
  readonly result: StepResult<Shorter>;
  readonly refused: readonly Unproven[];
}

/**
 * The same, and when a whole paragraph went, what is left is read once more: "he" at the head of the next one may be somebody else now. What is
 * found then is cut as well.
 */
export async function cutAndReadAgain(
  ask: Ask,
  judged: Judged,
  input: StoryWriterInput,
  research: readonly EvidencePassage[],
  words: keyof typeof ROUNDS,
): Promise<CutAndRead> {
  const cut = cutToProven(judged);
  if (!cut.ok || cut.value.kept.length === judged.story.paragraphs.length) return { result: cut, refused: [] };
  const { story, kept } = cut.value;
  const { unproven, truth } = await examine(ask, ROUNDS[words].afterCut, story, { ...input, passages: research });
  const placeBefore = (at: number): number => kept[at] ?? at;
  const refused = unproven.map((each): Unproven => {
    const { at } = each.sentence;
    return typeof at === 'number' ? { ...each, sentence: { ...each.sentence, at: placeBefore(at) } } : each;
  });
  const again = cutToProven({ story, unproven, truth });
  if (!again.ok) return { result: again, refused };
  const value = { story: again.value.story, kept: again.value.kept.map(placeBefore) };
  return { result: { ok: true, value }, refused };
}
