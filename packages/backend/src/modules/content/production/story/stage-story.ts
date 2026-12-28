import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Answered, type Ask, type Unfinished } from './ask.js';
import { drawMissing, unrecognised, type MadeThing } from './draw-missing.js';
import { betterOfTwo, type Try } from './better-of-two.js';
import { lookAt, lookedAtBoth, type Eyes, type Looked } from './look-at-pictures.js';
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

interface SeenPictures extends Pictures {
  readonly looked: Looked;
}
const asTry = ({ answer, staging, looked }: SeenPictures): Try => ({ answer, staging, verdicts: looked.verdicts });

/** The better pictures of both, stage by stage; where that cannot be done, the better of the two as a whole. */
async function bestOf(ask: Ask, eyes: Eyes, input: StageWriterInput, before: SeenPictures, after: SeenPictures) {
  const whole = badness(after.looked.verdicts) < badness(before.looked.verdicts) ? after : before;
  const mixed = betterOfTwo(asTry(before), asTry(after));
  if (mixed === null) return whole;
  const read = readPictures(mixed.answer, input);
  if (!read.ok) return whole;
  const drawn = await drawMissing(ask, eyes, read.value, [...after.made, ...before.made]);
  if (drawn.kind === 'failed') return whole;
  const looked = lookedAtBoth(before.looked, after.looked, mixed.mended);
  return { answer: mixed.answer, staging: drawn.staging, made: drawn.made, looked };
}

const ROUNDS = ['1', '2', '3'] as const;
/** At most three more tries at the pictures that somebody saw wrong. A picture that was right is never lost to a repair. */
async function lookAndMend(ask: Ask, eyes: Eyes, input: StageWriterInput, first: Pictures): Promise<StagedStory> {
  let best: SeenPictures = { ...first, looked: await lookAt(ask, eyes, input, first.staging, '0', null) };
  for (const round of ROUNDS) {
    const { looked, staging, answer, made } = best;
    if (arePublishable(looked.verdicts)) break;
    const faults = [...pictureFaults(staging, looked.seen, looked.verdicts), ...unrecognised(made)];
    const request = askToMendWhatWasSeen(input, answer, faults);
    const next = await writePictures(ask, input, `pictures-seen-${round}`, request, answer);
    if (!next.result.ok) continue;
    const drawn = await drawMissing(ask, eyes, next.result.value, made);
    if (drawn.kind === 'failed') continue;
    const again = await lookAt(ask, eyes, input, drawn.staging, round, looked);
    best = await bestOf(ask, eyes, input, best, { answer: next.answer, ...drawn, looked: again });
  }
  return { staging: best.staging, verdicts: best.looked.verdicts };
}
