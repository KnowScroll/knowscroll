import type { Fault } from '@knowscroll/scroll-model/admission';
import type { Drawing, Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, failed, type Answered, type Ask, type Unfinished } from './ask.js';
import { paragraphsOf, type ToldStory } from './make-story.js';
import {
  arePublishable,
  askWhatIsSeen,
  askWhetherRight,
  badness,
  pictureFaults,
  readSeen,
  readVerdicts,
  type LookRequest,
  type Seen,
  type Still,
  type Verdicts,
} from './picture-check.js';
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
import { askForThing, askToMendThing, readThing } from './thing-maker.js';

/** What the making needs to look at its own pictures: somebody who draws them, and a model that can see. */
export interface Eyes {
  readonly draw: (staging: Staging) => Promise<readonly Still[]>;
  readonly look: (step: string, request: LookRequest) => Promise<string>;
}
export interface StagedStory {
  readonly staging: Staging;
  /** What the eye made of each picture: it goes with the Scroll to whoever reviews it. */
  readonly verdicts: Verdicts;
}

/** A model that sees twenty pictures at once mixes them up. */
const STILLS_AT_ONCE = 7;

/** The pictures: one staging for all paragraphs, a drawing for each thing the library does not have, and an eye on all of it. */
export async function stageStory(
  ask: Ask,
  eyes: Eyes,
  { plan, story }: ToldStory,
): Promise<({ readonly kind: 'staged' } & StagedStory) | Unfinished> {
  const input: StageWriterInput = { title: story.title, paragraphs: paragraphsOf(story), thread: plan.thread };
  const written = await writePictures(ask, input, 'pictures', askForPictures(input));
  if (!written.result.ok) return failed('pictures', written.result.faults);
  const first = await drawMissing(ask, written.result.value, []);
  if (first.kind === 'failed') return first;
  return { kind: 'staged', ...(await lookAndMend(ask, eyes, input, written.answer, first.staging)) };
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

/** Draws what the staging wants and nobody has drawn yet. */
async function drawMissing(
  ask: Ask,
  { staging, wanted }: WrittenStaging,
  known: readonly Drawing[],
): Promise<{ readonly kind: 'drawn'; readonly staging: Staging } | Unfinished> {
  const drawings: Drawing[] = [];
  for (const [name, thing] of Object.entries(wanted)) {
    const id = `${name}.v1`;
    const made = known.find((drawing) => drawing.id === id);
    if (made !== undefined) {
      drawings.push(made);
      continue;
    }
    const thread = staging.stages.some((stage) => stage.kind === 'scene' && isDrawn(stage.things[staging.thread], id));
    const asked = { id, thing, thread };
    const { result } = await askOnce(ask, {
      name: `thing-${name}`,
      request: askForThing(asked),
      read: (reply) => readThing(reply, asked),
      mend: (reply, faults) => askToMendThing(asked, reply, faults),
    });
    if (!result.ok) return failed(`thing-${name}`, result.faults);
    drawings.push(result.value);
  }
  return { kind: 'drawn', staging: { ...staging, drawings } };
}
const isDrawn = (thing: object | undefined, id: string): boolean =>
  thing !== undefined && 'drawn' in thing && thing.drawn === id;

/** One look at a staging: the stills, what was seen in them, and what that is worth. */
interface Looked {
  readonly stills: ReadonlyMap<string, string>;
  readonly seen: Seen;
  readonly verdicts: Verdicts;
}

/** An answer that leaves a picture out is asked for once more. A picture that nobody has seen is not a checked picture. */
async function seeOnce(eyes: Eyes, step: string, stills: readonly Still[]): Promise<Seen> {
  for (const name of [step, `${step}-again`]) {
    const seen = readSeen(await eyes.look(name, askWhatIsSeen(stills)), stills);
    if (seen !== null) return seen;
  }
  throw new Error(`the model that looks did not say what is in the pictures of ${step}`);
}

/** Looks at every picture that is new, and keeps what was said about the others. */
async function lookAt(
  ask: Ask,
  eyes: Eyes,
  input: StageWriterInput,
  staging: Staging,
  round: number,
  before: Looked | null,
): Promise<Looked> {
  const all = await eyes.draw(staging);
  const fresh = all.filter(({ paragraph, jpeg }) => before?.stills.get(paragraph) !== jpeg);
  const batches = Array.from({ length: Math.ceil(fresh.length / STILLS_AT_ONCE) }, (_, index) =>
    fresh.slice(index * STILLS_AT_ONCE, (index + 1) * STILLS_AT_ONCE),
  );
  const parts = await Promise.all(
    batches.map((batch, index) => seeOnce(eyes, `seen-${String(round)}-${String(index)}`, batch)),
  );
  const seen: Seen = parts.reduce((all, each) => ({ ...all, ...each }), {});
  const stills = new Map(all.map(({ paragraph, jpeg }) => [paragraph, jpeg]));
  if (fresh.length === 0) return { stills, seen: before?.seen ?? {}, verdicts: before?.verdicts ?? {} };
  const { result } = await askOnce(ask, {
    name: `right-${String(round)}`,
    request: askWhetherRight(input, staging, seen),
    read: (reply) => readVerdicts(reply, seen),
    mend: () => askWhetherRight(input, staging, seen),
  });
  if (!result.ok) throw new Error('the model that compares pictures with the text gave no verdict');
  return { stills, seen: { ...before?.seen, ...seen }, verdicts: { ...before?.verdicts, ...result.value } };
}

/** At most two more tries at the pictures that somebody saw wrong. The best staging is kept, never simply the last. */
async function lookAndMend(
  ask: Ask,
  eyes: Eyes,
  input: StageWriterInput,
  written: string,
  staging: Staging,
): Promise<StagedStory> {
  let answer = written;
  let now = { staging, looked: await lookAt(ask, eyes, input, staging, 0, null) };
  let best = now;
  for (const round of [1, 2]) {
    if (arePublishable(best.looked.verdicts)) break;
    const faults: readonly Fault[] = pictureFaults(now.staging, now.looked.seen, now.looked.verdicts);
    const name = `pictures-seen-${String(round)}`;
    const next = await writePictures(ask, input, name, askToMendWhatWasSeen(input, answer, faults), answer);
    if (!next.result.ok) break;
    const drawn = await drawMissing(ask, next.result.value, now.staging.drawings);
    if (drawn.kind === 'failed') break;
    answer = next.answer;
    now = { staging: drawn.staging, looked: await lookAt(ask, eyes, input, drawn.staging, round, now.looked) };
    if (badness(now.looked.verdicts) < badness(best.looked.verdicts)) best = now;
  }
  return { staging: best.staging, verdicts: best.looked.verdicts };
}
