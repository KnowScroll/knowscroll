import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Answered, type Ask, type Unfinished } from './ask.js';
import { drawMissing, isWholeDrawn, madeInBoth, NOTHING_MADE, notUsable, type Made } from './draw-missing.js';
import { betterOfTwo, type Try } from './better-of-two.js';
import { lookAt, lookedAtAll, lookedAtBoth, type Eyes, type Looked } from './look-at-pictures.js';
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
  const drawn = await drawMissing(ask, eyes, input, written.result.value, NOTHING_MADE, 'first');
  if (drawn.kind === 'failed') return drawn;
  const first = await withoutUseless(ask, eyes, input, { answer: written.answer, ...drawn });
  if (!isWholeDrawn(first.made)) return failed('sketch', notUsable(first.made));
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
  readonly made: Made;
}

/** Before anybody looks at the whole story: the pictures again, without what could not be drawn. */
async function withoutUseless(ask: Ask, eyes: Eyes, input: StageWriterInput, first: Pictures): Promise<Pictures> {
  const faults = notUsable(first.made);
  if (faults.length === 0) return first;
  const request = askToMendWhatWasSeen(input, first.answer, faults);
  const again = await writePictures(ask, input, 'pictures-without', request, first.answer);
  if (!again.result.ok) return first;
  const drawn = await drawMissing(ask, eyes, input, again.result.value, first.made, 'without');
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
  const drawn = await drawMissing(ask, eyes, input, read.value, madeInBoth(after.made, before.made), 'both');
  if (drawn.kind === 'failed') return whole;
  const looked = lookedAtBoth(before.looked, after.looked, mixed.mended);
  return { answer: mixed.answer, staging: drawn.staging, made: drawn.made, looked };
}

/** A sketch was looked at while it was drawn, and nobody looks at the same picture twice. */
const seenAlready = (made: Made): readonly Looked[] =>
  made.sketches.flatMap(({ drawn }) => (drawn === null ? [] : [drawn.looked]));

const ROUNDS = ['1', '2', '3'] as const;
/** At most three more tries at the pictures that somebody saw wrong. A picture that was right is never lost to a repair. */
async function lookAndMend(ask: Ask, eyes: Eyes, input: StageWriterInput, first: Pictures): Promise<StagedStory> {
  const looked = await lookAt(ask, eyes, input, first.staging, '0', lookedAtAll(seenAlready(first.made)));
  let best: SeenPictures = { ...first, looked };
  for (const round of ROUNDS) {
    const { looked, staging, answer, made } = best;
    if (arePublishable(looked.verdicts)) break;
    const faults = [...pictureFaults(staging, looked.seen, looked.verdicts), ...notUsable(made)];
    const request = askToMendWhatWasSeen(input, answer, faults);
    const next = await writePictures(ask, input, `pictures-seen-${round}`, request, answer);
    if (!next.result.ok) continue;
    const drawn = await drawMissing(ask, eyes, input, next.result.value, made, round);
    if (drawn.kind === 'failed' || !isWholeDrawn(drawn.made)) continue;
    const known = lookedAtAll([looked, ...seenAlready(drawn.made)]);
    const again = await lookAt(ask, eyes, input, drawn.staging, round, known);
    best = await bestOf(ask, eyes, input, best, { answer: next.answer, ...drawn, looked: again });
  }
  return { staging: best.staging, verdicts: best.looked.verdicts };
}
