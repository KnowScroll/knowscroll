import type { Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, MORE_REPAIRS, orAsBefore, ROOM, type Answered, type Ask, type Unfinished } from './ask.js';
import { drawMissing, isWholeDrawn, madeInBoth, NOTHING_MADE, notUsable, type Made } from './draw-missing.js';
import { layPictures } from './lay-pictures.js';
import { betterOfTwo, type Try } from './better-of-two.js';
import { lookAt, lookedAtAll, lookedAtBoth, type Eyes, type Looked } from './look-at-pictures.js';
import type { ToldStory } from './make-story.js';
import { pagesOf } from './pages.js';
import { arePublishable, badness, pictureFaults, withRepeats, type Seen, type Verdicts } from './picture-check.js';
import { READERS } from './picture-readers.js';
import type { Sketches } from './stage-guide.js';
import { sketchedPages } from './sketch/draw-sketches.js';
import type { SketchedPages } from './sketch/sketch-check.js';
import {
  askForPictures,
  askToMendPictures,
  askToMendWhatWasSeen,
  readPictures,
  type Slips,
  type StageWriterInput,
  type WrittenStaging,
} from './stage-writer.js';
import type { StepRequest } from './step.js';

/** One picture for each page, and what the eye made of it. */
export interface StagedPages {
  readonly staging: Staging;
  readonly seen: Seen;
  readonly verdicts: Verdicts;
  /** The pages that a program drew. When their words change, the program is read again. */
  readonly sketched: SketchedPages;
}

/** The pictures: one for each page, a drawing for each thing the library does not have, and an eye on all of it. */
export async function stageStory(
  ask: Ask,
  eyes: Eyes,
  { plan, story }: ToldStory,
  sketches: Sketches = 'of-things',
): Promise<({ readonly kind: 'staged' } & StagedPages) | Unfinished> {
  const input: StageWriterInput = { title: story.title, pages: pagesOf(story), thread: plan.thread, sketches };
  const at: Easel = { ask, eyes, input, write: pictureWriter(ask, input) };
  // Every word is proven by now, and without its first pictures the story is lost.
  const written = await at.write('pictures', askForPictures(input), { repairs: MORE_REPAIRS });
  if (!written.result.ok) return failed('pictures', written.result.faults);
  const drawn = await drawMissing(ask, eyes, input, written.result.value, NOTHING_MADE, 'first');
  const first = await withoutUseless(at, { answer: written.answer, ...drawn });
  if (!isWholeDrawn(first.made)) return failed('drawings', notUsable(first.made));
  return { kind: 'staged', ...(await lookAndMend(at, first)) };
}

type WritePictures = (
  name: string,
  request: StepRequest,
  how?: { readonly over?: string; readonly repairs?: readonly string[] },
) => Promise<Answered<WrittenStaging>>;
/** What the pictures of one story are made with. */
interface Easel {
  readonly ask: Ask;
  readonly eyes: Eyes;
  readonly input: StageWriterInput;
  readonly write: WritePictures;
}

/** That the yellow thing is missing is told once for the whole story: who begins without it on purpose does so in every round. */
function pictureWriter(ask: Ask, input: StageWriterInput): WritePictures {
  let first: Slips = 'all';
  return (name, request, how = {}) => {
    let slips = first;
    first = 'people';
    return askOnce(ask, {
      name,
      request,
      read: (answer) => {
        const read = readPictures(answer, input, slips);
        slips = 'none';
        return read;
      },
      settle: (answer) => readPictures(answer, input, 'drawable'),
      mend: (answer, faults) => askToMendPictures(input, answer, faults),
      lay: layPictures,
      ...how,
    });
  };
}

interface Pictures {
  readonly answer: string;
  readonly staging: Staging;
  readonly made: Made;
}

/** Before anybody looks at the whole story: the pictures again, without what could not be drawn. */
async function withoutUseless({ ask, eyes, input, write }: Easel, first: Pictures): Promise<Pictures> {
  const faults = notUsable(first.made);
  if (faults.length === 0) return first;
  const request = askToMendWhatWasSeen(input, first.answer, faults);
  const again = await write('pictures-without', request, { over: first.answer });
  if (!again.result.ok) return first;
  const drawn = await drawMissing(ask, eyes, input, again.result.value, first.made, 'without');
  return { answer: again.answer, ...drawn };
}

interface SeenPictures extends Pictures {
  readonly looked: Looked;
}
const verdictsOf = ({ staging, looked }: SeenPictures): Verdicts => withRepeats(staging, looked.verdicts);
const asTry = (pictures: SeenPictures): Try => ({
  answer: pictures.answer,
  staging: pictures.staging,
  verdicts: verdictsOf(pictures),
});

/** A sketch was looked at while it was drawn, and nobody looks at the same picture twice. */
const seenAlready = (made: Made): readonly Looked[] =>
  made.sketches.flatMap(({ drawn }) => (drawn === null ? [] : [drawn.looked]));

/** The better pictures of both, stage by stage; where that cannot be done, the better of the two as a whole. */
async function bestOf(at: Easel, round: string, before: SeenPictures, after: SeenPictures): Promise<SeenPictures> {
  const whole = badness(verdictsOf(after)) < badness(verdictsOf(before)) ? after : before;
  return orAsBefore(whole, async () => {
    const both = await mixOf(at, `both-${round}`, before, after);
    return both !== null && badness(verdictsOf(both)) <= badness(verdictsOf(whole)) ? both : whole;
  });
}

async function mixOf(
  { ask, eyes, input }: Easel,
  name: string,
  before: SeenPictures,
  after: SeenPictures,
): Promise<SeenPictures | null> {
  const mixed = betterOfTwo(asTry(before), asTry(after));
  const read = mixed === null ? null : readPictures(mixed.answer, input, 'drawable');
  if (mixed === null || read?.ok !== true) return null;
  const drawn = await drawMissing(ask, eyes, input, read.value, madeInBoth(after.made, before.made), name);
  if (!isWholeDrawn(drawn.made)) return null;
  // With more sketches in one story each has less room, so some of them may be new drawings.
  const known = lookedAtAll([lookedAtBoth(before.looked, after.looked, mixed.mended), ...seenAlready(drawn.made)]);
  const looked = await lookAt(ask, eyes, input, drawn.staging, name, known, READERS);
  return { answer: mixed.answer, ...drawn, looked };
}

/** One more try at what the readers found wrong. */
async function mended(at: Easel, round: string, before: SeenPictures): Promise<SeenPictures> {
  const { ask, eyes, input, write } = at;
  const { looked, staging, answer, made } = before;
  const faults = [...pictureFaults(staging, looked.seen, verdictsOf(before)), ...notUsable(made)];
  const next = await write(`pictures-seen-${round}`, askToMendWhatWasSeen(input, answer, faults), { over: answer });
  if (!next.result.ok) return before;
  const drawn = await drawMissing(ask, eyes, input, next.result.value, made, round);
  if (!isWholeDrawn(drawn.made)) return before;
  const known = lookedAtAll([looked, ...seenAlready(drawn.made)]);
  const again = await lookAt(ask, eyes, input, drawn.staging, round, known, READERS);
  return bestOf(at, round, before, { answer: next.answer, ...drawn, looked: again });
}

const ROUNDS = ['1', '2', '3', '4'] as const;
/** At most four more tries at the pictures that one of the readers found wrong. A picture that was right is never lost to a repair. */
async function lookAndMend(at: Easel, first: Pictures): Promise<StagedPages> {
  const { ask, eyes, input } = at;
  const looked = await lookAt(ask, eyes, input, first.staging, '0', lookedAtAll(seenAlready(first.made)), READERS);
  let best: SeenPictures = { ...first, looked };
  for (const round of ROUNDS) {
    if (arePublishable(verdictsOf(best)) || eyes.questionsLeft() < ROOM.pictures) break;
    const before = best;
    best = await orAsBefore(before, () => mended(at, round, before));
  }
  return {
    staging: best.staging,
    seen: best.looked.seen,
    verdicts: best.looked.verdicts,
    sketched: sketchedPages(best.staging, best.made.sketches),
  };
}
