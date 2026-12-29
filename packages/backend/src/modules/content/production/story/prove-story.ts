import type { Fault } from '@knowscroll/scroll-model/admission';
import type { EvidencePassage } from '../evidence.js';
import { askOnce, type Answered, type Ask } from './ask.js';
import { askExpertAgain, askForExpert, readExpert, together } from './expert-read.js';
import {
  askForFacts,
  askToMendFacts,
  factFaults,
  readFacts,
  withoutWrong,
  type Shorter,
  type Unproven,
} from './fact-check.js';
import type { StepResult } from './step.js';
import { askToMendWords, layWords, readWords, type StoryWriterInput, type WrittenStory } from './story-writer.js';
import { isWhole, paragraphOfFault, wordFaults } from './word-faults.js';

interface Examined {
  readonly unproven: readonly Unproven[];
  readonly truth: readonly Fault[];
  readonly style: readonly Fault[];
}

/** An unreadable check proves nothing. */
function verdictOf(name: string, { result }: Answered<readonly Unproven[]>): readonly Unproven[] {
  if (result.ok) return result.value;
  throw new Error(`the ${name} check gave no verdict: ${result.faults.map(({ problem }) => problem).join('; ')}`);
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
  const found = await Promise.all([facts, ...experts]);
  return { unproven: together(...found), ...wordFaults(story, input) };
}

/**
 * A model that is asked to mend two paragraphs likes to write all of them again, and brings new faults into the good ones. When every
 * fault lies in a paragraph, or in the title, the others stay as they were.
 */
function onlyMended(before: WrittenStory, after: WrittenStory, wrong: readonly Fault[]): WrittenStory {
  const places = new Set(wrong.map(paragraphOfFault));
  const inPlaces = wrong.every(
    (fault) => paragraphOfFault(fault) !== null || fault.at === 'title' || fault.at === 'dek',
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
  repairs: [{ mend: `mended-${name}`, check: `facts-${name}-last` }],
  styleToo: null,
  mayCutAnew: false,
});
/** Each repair is followed by a whole new check, because a repair can bring new faults. */
const ROUNDS = {
  /** The words as the editor left them. */
  edited: {
    check: 'facts',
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
} as const;

/** The words after their repairs, and what is still wrong with them. */
export interface Proven {
  readonly story: WrittenStory;
  readonly unproven: readonly Unproven[];
  readonly truth: readonly Fault[];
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
  for (const { mend, check } of repairs) {
    const wrong = [...found.truth, ...factFaults(found.unproven), ...(mend === styleToo ? found.style : [])];
    if (wrong.length === 0) break;
    const before = JSON.stringify(story);
    const mended = readWords(layWords(before, await ask(mend, askToMendWords(input, before, wrong))));
    if (!mended.ok) continue;
    const after = onlyMended(story, mended.value, wrong);
    if (!mayCutAnew && !standsAsBefore(story, after)) continue;
    story = after;
    found = await examine(ask, check, story, whole);
  }
  return { story, unproven: found.unproven, truth: found.truth };
}

/** The same paragraphs under the same pictures, whatever they say. */
const standsAsBefore = (before: WrittenStory, after: WrittenStory): boolean =>
  before.paragraphs.length === after.paragraphs.length &&
  before.paragraphs.every(({ see }, index) => see === after.paragraphs[index]?.see);

/**
 * What is still untrue is cut out. It leaves a gap in the telling and is therefore the last thing to do. It fails when too little is left,
 * or when the title is wrong.
 */
export function cutToProven({ story, unproven, truth }: Proven): StepResult<Shorter> {
  if (unproven.length + truth.length === 0)
    return { ok: true, value: { story, kept: story.paragraphs.map((_, index) => index) } };
  const cut = withoutWrong(story, unproven, truth);
  return cut !== null && isWhole(cut.story)
    ? { ok: true, value: cut }
    : { ok: false, faults: [...truth, ...factFaults(unproven)] };
}
