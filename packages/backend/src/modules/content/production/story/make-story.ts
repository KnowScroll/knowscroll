import type { Fault } from '@knowscroll/scroll-model/admission';
import type { EvidencePassage } from '../evidence.js';
import { askOnce, failed, type Answered, type Ask, type Unfinished } from './ask.js';
import { askExpertAgain, askForExpert, readExpert, together } from './expert-read.js';
import { askForFacts, askToMendFacts, factFaults, readFacts, withoutWrong, type Unproven } from './fact-check.js';
import type { StageWriterInput } from './stage-writer.js';
import type { StepResult } from './step.js';
import { askForEdit } from './story-editor.js';
import { askForStory, askToMendStory, citedBy, readStory, type StoryPlan } from './story-plan.js';
import {
  askForWords,
  askToMendWords,
  layWords,
  readWords,
  wordsOfParagraph,
  type StoryWriterInput,
  type WrittenStory,
} from './story-writer.js';
import { isWhole, paragraphOfFault, wordFaults } from './word-faults.js';

export interface StoryResearch {
  readonly brief: string;
  readonly passages: readonly EvidencePassage[];
  readonly pages: readonly { readonly url: string }[];
}
export interface ToldStory {
  readonly plan: StoryPlan;
  readonly story: WrittenStory;
}
export type StagedParagraphs = StageWriterInput['paragraphs'];

/** The research holds no story. More pages may help; another try will not. */
export interface NoStory {
  readonly kind: 'none';
  readonly why: string;
}

async function writeStory(ask: Ask, input: StoryWriterInput): Promise<StepResult<WrittenStory>> {
  const draft = await ask('draft', askForWords(input));
  const read = readWords(draft);
  // The draft gets no repair of its own: what is wrong with it goes to the editor, who writes it again anyway.
  const wrong = read.ok ? wordFaults(read.value, input) : { truth: read.faults, style: [] };
  const { result } = await askOnce(ask, {
    name: 'edit',
    request: askForEdit({ ...input, draft, faults: [...wrong.truth, ...wrong.style] }),
    read: readWords,
    mend: (reply, faults) => askToMendWords(input, reply, faults),
    lay: layWords,
  });
  return result;
}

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

/** Each repair is followed by a whole new check, because a repair can bring new faults. */
const REPAIRS = [
  { mend: 'mended', check: 'facts-again' },
  { mend: 'mended-again', check: 'facts-last' },
] as const;

/**
 * Mends everything that is wrong at once: figures, copies, tone and sentences without proof. What is still untrue after two repairs is
 * cut out, which leaves a gap in the telling and is therefore the last thing to do.
 */
async function putRight(
  ask: Ask,
  edited: WrittenStory,
  input: StoryWriterInput,
  research: readonly EvidencePassage[],
): Promise<StepResult<WrittenStory>> {
  const whole = { ...input, passages: research };
  let story = edited;
  let found = await examine(ask, 'facts', story, whole);
  for (const { mend, check } of REPAIRS) {
    // A weak sentence is worth one repair, and no second one.
    const wrong = [...found.truth, ...factFaults(found.unproven), ...(mend === 'mended' ? found.style : [])];
    if (wrong.length === 0) break;
    const before = JSON.stringify(story);
    const mended = readWords(layWords(before, await ask(mend, askToMendWords(input, before, wrong))));
    if (!mended.ok) continue;
    story = onlyMended(story, mended.value, wrong);
    found = await examine(ask, check, story, whole);
  }
  if (found.unproven.length + found.truth.length === 0) return { ok: true, value: story };
  const cut = withoutWrong(story, found.unproven, found.truth);
  return cut !== null && isWhole(cut)
    ? { ok: true, value: cut }
    : { ok: false, faults: [...found.truth, ...factFaults(found.unproven)] };
}

/** The words: found, written, edited, proven. */
export async function tellStory(
  ask: Ask,
  research: StoryResearch,
): Promise<({ readonly kind: 'told' } & ToldStory) | NoStory | Unfinished> {
  const { result: found } = await askOnce(ask, {
    name: 'plan',
    request: askForStory(research),
    read: (reply) => readStory(reply, research),
    mend: (reply, faults) => askToMendStory(research, reply, faults),
  });
  if (!found.ok) return failed('plan', found.faults);
  if (found.value.kind === 'none') return found.value;
  const { plan } = found.value;
  // A writer who sees everything uses everything. The checks below still know all of it.
  const cited = new Set(citedBy(plan));
  const chosen = { ...research, plan, passages: research.passages.filter(({ handle }) => cited.has(handle)) };
  const edited = await writeStory(ask, chosen);
  if (!edited.ok) return failed('edit', edited.faults);
  const right = await putRight(ask, edited.value, chosen, research.passages);
  return right.ok ? { kind: 'told', plan, story: right.value } : failed('facts', right.faults);
}

export const paragraphsOf = ({ paragraphs }: WrittenStory): StagedParagraphs =>
  paragraphs.map((paragraph, index) => ({
    id: `p${String(index + 1)}`,
    text: wordsOfParagraph(paragraph),
    quote: 'quote' in paragraph,
  }));
