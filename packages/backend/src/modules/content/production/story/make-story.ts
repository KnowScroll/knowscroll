import type { Fault } from '@knowscroll/scroll-model/admission';
import type { Drawing, Staging } from '@knowscroll/scroll-model/stage';
import type { EvidencePassage } from '../evidence.js';
import { askForFacts, askToMendFacts, factFaults, readFacts, withoutWrong, type Unproven } from './fact-check.js';
import { askForPictures, askToMendPictures, layPictures, readPictures, type StageWriterInput } from './stage-writer.js';
import type { StepRequest, StepResult } from './step.js';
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
import { askForThing, askToMendThing, readThing } from './thing-maker.js';
import { isWhole, paragraphOfFault, wordFaults } from './word-faults.js';

/**
 * The whole way from research to a staged story. It calls no model itself: `ask` does, and whoever gives it may keep every reply by the name
 * of its step, so that a run that broke off goes on where it stopped.
 */
export type Ask = (step: string, request: StepRequest) => Promise<string>;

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

/** The step that could not be put right, and what stayed wrong. */
export interface Unfinished {
  readonly kind: 'failed';
  readonly step: string;
  readonly faults: readonly Fault[];
}
/** The research holds no story. More pages may help; another try will not. */
export interface NoStory {
  readonly kind: 'none';
  readonly why: string;
}

interface Mendable<Value> {
  readonly name: string;
  readonly request: StepRequest;
  readonly read: (reply: string) => StepResult<Value>;
  readonly mend: (reply: string, faults: readonly Fault[]) => StepRequest;
  /** Lays a repair that sends only what changed over the whole answer; without it a repair is a whole answer. */
  readonly lay?: (before: string, repair: string) => string;
}

/** One question with at most two repairs. */
async function askOnce<Value>(
  ask: Ask,
  { name, request, read, mend, lay }: Mendable<Value>,
): Promise<StepResult<Value>> {
  let answer = await ask(name, request);
  let result = read(answer);
  for (const again of ['mended', 'mended-again']) {
    if (result.ok) return result;
    const repair = await ask(`${name}-${again}`, mend(answer, result.faults));
    answer = lay === undefined ? repair : lay(answer, repair);
    result = read(answer);
  }
  return result;
}

const failed = (step: string, faults: readonly Fault[]): Unfinished => ({ kind: 'failed', step, faults });

async function writeStory(ask: Ask, input: StoryWriterInput): Promise<StepResult<WrittenStory>> {
  const draft = await ask('draft', askForWords(input));
  const read = readWords(draft);
  // The draft gets no repair of its own: what is wrong with it goes to the editor, who writes it again anyway.
  const wrong = read.ok ? wordFaults(read.value, input) : { truth: read.faults, style: [] };
  return askOnce(ask, {
    name: 'edit',
    request: askForEdit({ ...input, draft, faults: [...wrong.truth, ...wrong.style] }),
    read: readWords,
    mend: (reply, faults) => askToMendWords(input, reply, faults),
    lay: layWords,
  });
}

interface Examined {
  readonly unproven: readonly Unproven[];
  readonly truth: readonly Fault[];
  readonly style: readonly Fault[];
}

/** The whole research may prove a sentence, also a passage that the writer never saw. */
async function examine(ask: Ask, name: string, story: WrittenStory, input: StoryWriterInput): Promise<Examined> {
  const asked = { story, passages: input.passages };
  const facts = await askOnce(ask, {
    name,
    request: askForFacts(asked),
    read: (reply) => readFacts(reply, asked),
    mend: (reply, faults) => askToMendFacts(asked, reply, faults),
  });
  // An unreadable check proves nothing.
  if (!facts.ok)
    throw new Error(`the ${name} check gave no verdict: ${facts.faults.map((each) => each.problem).join('; ')}`);
  return { unproven: facts.value, ...wordFaults(story, input) };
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
  const found = await askOnce(ask, {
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

/** The pictures: one staging for all paragraphs, and a drawing for each thing the library does not have. */
export async function stageStory(
  ask: Ask,
  { plan, story }: ToldStory,
): Promise<{ readonly kind: 'staged'; readonly staging: Staging } | Unfinished> {
  const input: StageWriterInput = { title: story.title, paragraphs: paragraphsOf(story), thread: plan.thread };
  const pictures = await askOnce(ask, {
    name: 'pictures',
    request: askForPictures(input),
    read: (reply) => readPictures(reply, input),
    mend: (reply, faults) => askToMendPictures(input, reply, faults),
    lay: layPictures,
  });
  if (!pictures.ok) return failed('pictures', pictures.faults);
  const { staging, wanted } = pictures.value;
  const drawings: Drawing[] = [];
  for (const [name, thing] of Object.entries(wanted)) {
    const id = `${name}.v1`;
    const thread = staging.stages.some((stage) => stage.kind === 'scene' && isDrawn(stage.things[staging.thread], id));
    const asked = { id, thing, thread };
    const drawn = await askOnce(ask, {
      name: `thing-${name}`,
      request: askForThing(asked),
      read: (reply) => readThing(reply, asked),
      mend: (reply, faults) => askToMendThing(asked, reply, faults),
    });
    if (!drawn.ok) return failed(`thing-${name}`, drawn.faults);
    drawings.push(drawn.value);
  }
  return { kind: 'staged', staging: { ...staging, drawings } };
}

const isDrawn = (thing: object | undefined, id: string): boolean =>
  thing !== undefined && 'drawn' in thing && thing.drawn === id;
