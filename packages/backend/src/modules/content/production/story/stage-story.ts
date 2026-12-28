import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Answered, type Ask, type Unfinished } from './ask.js';
import { drawMissing, unrecognised, type MadeThing } from './draw-missing.js';
import { lookAt, type Eyes } from './look-at-pictures.js';
import { paragraphsOf, type ToldStory } from './make-story.js';
import { arePublishable, badness, pictureFaults, type Verdicts } from './picture-check.js';
import {
  askForPictures,
  askToMendPictures,
  askToMendWhatWasSeen,
  layPictures,
  readPictures,
  type StageWriterInput,
  type WrittenStaging,
} from './stage-writer.js';
import type { StepRequest } from './step.js';

export interface StagedStory {
  readonly staging: Staging;
  /** What the eye made of each picture: it goes with the Scroll to whoever reviews it. */
  readonly verdicts: Verdicts;
}

/** The pictures: one staging for all paragraphs, a drawing for each thing the library does not have, and an eye on all of it. */
export async function stageStory(
  ask: Ask,
  eyes: Eyes,
  { plan, story }: ToldStory,
): Promise<({ readonly kind: 'staged' } & StagedStory) | Unfinished> {
  const input: StageWriterInput = { title: story.title, paragraphs: paragraphsOf(story), thread: plan.thread };
  const written = await writePictures(ask, input, 'pictures', askForPictures(input));
  if (!written.result.ok) return failed('pictures', written.result.faults);
  const drawn = await drawMissing(ask, eyes, written.result.value, []);
  if (drawn.kind === 'failed') return drawn;
  const first = await withoutUnrecognised(ask, eyes, input, { answer: written.answer, ...drawn });
  return { kind: 'staged', ...(await lookAndMend(ask, eyes, input, first)) };
}

const writePictures = (
  ask: Ask,
  input: StageWriterInput,
  name: string,
  request: StepRequest,
  over?: string,
): Promise<Answered<WrittenStaging>> =>
  askOnce(ask, {
    name,
    request,
    read: (answer) => readPictures(answer, input),
    mend: (answer, faults) => askToMendPictures(input, answer, faults),
    lay: layPictures,
    ...(over === undefined ? {} : { over }),
  });

interface Pictures {
  readonly answer: string;
  readonly staging: Staging;
  readonly made: readonly MadeThing[];
}

/** Before anybody looks at the whole story: the pictures again, without the things that could not be drawn. */
async function withoutUnrecognised(ask: Ask, eyes: Eyes, input: StageWriterInput, first: Pictures): Promise<Pictures> {
  const faults = unrecognised(first.made);
  if (faults.length === 0) return first;
  const request = askToMendWhatWasSeen(input, first.answer, faults);
  const again = await writePictures(ask, input, 'pictures-without', request, first.answer);
  if (!again.result.ok) return first;
  const drawn = await drawMissing(ask, eyes, again.result.value, first.made);
  return drawn.kind === 'failed' ? first : { answer: again.answer, staging: drawn.staging, made: drawn.made };
}

/** At most two more tries at the pictures that somebody saw wrong. The best staging is kept, never simply the last. */
async function lookAndMend(ask: Ask, eyes: Eyes, input: StageWriterInput, first: Pictures): Promise<StagedStory> {
  let { answer, made } = first;
  const { staging } = first;
  let now = { staging, looked: await lookAt(ask, eyes, input, staging, '0', null) };
  let best = now;
  for (const round of [1, 2]) {
    if (arePublishable(best.looked.verdicts)) break;
    const faults = [...pictureFaults(now.staging, now.looked.seen, now.looked.verdicts), ...unrecognised(made)];
    const name = `pictures-seen-${String(round)}`;
    const next = await writePictures(ask, input, name, askToMendWhatWasSeen(input, answer, faults), answer);
    if (!next.result.ok) break;
    const drawn = await drawMissing(ask, eyes, next.result.value, made);
    if (drawn.kind === 'failed') break;
    ({ made } = drawn);
    answer = next.answer;
    now = { staging: drawn.staging, looked: await lookAt(ask, eyes, input, drawn.staging, String(round), now.looked) };
    if (badness(now.looked.verdicts) < badness(best.looked.verdicts)) best = now;
  }
  return { staging: best.staging, verdicts: best.looked.verdicts };
}
