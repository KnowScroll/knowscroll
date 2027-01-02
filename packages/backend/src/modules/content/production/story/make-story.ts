import type { EvidencePassage } from '../evidence.js';
import { askOnce, failed, type Ask, type Unfinished } from './ask.js';
import { cutAndReadAgain, mendUntilProven } from './prove-story.js';
import type { StepResult } from './step.js';
import { askForEdit } from './story-editor.js';
import { askForStory, askToMendStory, citedBy, readStory, type StoryPlan } from './story-plan.js';
import {
  askForWords,
  askToMendWords,
  layWords,
  readWords,
  type StoryWriterInput,
  type WrittenStory,
} from './story-writer.js';
import { wordFaults } from './word-faults.js';

export interface StoryResearch {
  readonly brief: string;
  readonly passages: readonly EvidencePassage[];
  readonly pages: readonly { readonly url: string }[];
}
export interface ToldStory {
  readonly plan: StoryPlan;
  readonly story: WrittenStory;
}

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
    // The faults count the paragraphs as they were read, so the editor gets the draft in that form.
    request: askForEdit({
      ...input,
      draft: read.ok ? JSON.stringify(read.value) : draft,
      faults: [...wrong.truth, ...wrong.style],
    }),
    read: readWords,
    mend: (reply, faults) => askToMendWords(input, reply, faults),
    lay: layWords,
  });
  return result;
}

/** A writer who sees everything uses everything. The checks still know all of it. */
export function chosenFor(plan: StoryPlan, research: StoryResearch): StoryWriterInput {
  const cited = new Set(citedBy(plan));
  return { ...research, plan, passages: research.passages.filter(({ handle }) => cited.has(handle)) };
}

/** The words: found, written, edited, proven. */
export async function tellStory(
  ask: Ask,
  research: StoryResearch,
): Promise<({ readonly kind: 'told' } & ToldStory) | NoStory | Unfinished> {
  let slips: 'told' | 'let-pass' = 'told';
  const { result: found } = await askOnce(ask, {
    name: 'plan',
    request: askForStory(research),
    read: (reply) => {
      const read = readStory(reply, research, slips);
      slips = 'let-pass';
      return read;
    },
    mend: (reply, faults) => askToMendStory(research, reply, faults),
  });
  if (!found.ok) return failed('plan', found.faults);
  if (found.value.kind === 'none') return found.value;
  const { plan } = found.value;
  const chosen = chosenFor(plan, research);
  const edited = await writeStory(ask, chosen);
  if (!edited.ok) return failed('edit', edited.faults);
  const proven = await mendUntilProven(ask, edited.value, chosen, research.passages, 'edited');
  const { result: right } = await cutAndReadAgain(ask, proven, chosen, research.passages, 'edited');
  return right.ok ? { kind: 'told', plan, story: right.value.story } : failed('facts', right.faults);
}
