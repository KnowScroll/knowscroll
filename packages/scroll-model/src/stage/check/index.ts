import { z } from '../../zod.js';
import { THINGS, type ThingEntry } from '../catalogue/index.js';
import { Drawing } from '../drawing.js';
import { Stage, STAGE_LIMITS, Staging, type SceneBeat } from '../language.js';
import { visibleIn } from '../visible.js';
import { Faults, type Fault, type StagedParagraph } from './fault.js';
import { checkMap } from './map.js';
import { saysNumber, saysWords } from './said.js';
import { checkScene, THREAD_THINGS } from './scene.js';
import { shapeFaults } from './shape.js';
import { checkSketch } from './sketch.js';

export type { Fault, StagedParagraph } from './fault.js';
export { shapeFaults } from './shape.js';

export type Checked =
  { readonly ok: true; readonly staging: Staging } | { readonly ok: false; readonly faults: readonly Fault[] };

/** Checks everything code can know about a staging: its shape, its names, and that no word or number in it is missing from the text. */
export function checkStaging(input: unknown, title: string, paragraphs: readonly StagedParagraph[]): Checked {
  const parsed = Staging.safeParse(input);
  const faults = new Faults();
  const text: StoryText = {
    byId: new Map(paragraphs.map((paragraph) => [paragraph.id, paragraph])),
    whole: [title, ...paragraphs.map((paragraph) => paragraph.text)].join('\n'),
  };
  if (!parsed.success) {
    checkReadableStages(input, text, faults);
    return { ok: false, faults: [...shapeFaults(parsed.error.issues), ...faults.all()] };
  }
  const staging = parsed.data;
  checkOrder(staging, paragraphs, faults);
  staging.stages.forEach((stage, index) => checkStage(stage, staging.drawings, text, faults.at('stages', index)));
  checkThread(staging, faults);
  const list = faults.all();
  return list.length === 0 ? { ok: true, staging } : { ok: false, faults: list };
}

interface StoryText {
  readonly byId: ReadonlyMap<string, StagedParagraph>;
  readonly whole: string;
}

function checkStage(stage: Stage, drawings: readonly Drawing[], { byId, whole }: StoryText, faults: Faults): void {
  switch (stage.kind) {
    case 'scene':
      checkScene(stage, drawings, byId, faults);
      break;
    case 'map':
      checkMap(stage, byId, whole, faults);
      break;
    case 'sketch':
      checkSketch(stage, whole, faults);
  }
  checkWords(stage, byId, whole, faults);
  checkChanges(stage, faults);
}

const Readable = z.object({ stages: z.array(z.unknown()), drawings: z.array(Drawing) });

/** One badly shaped stage must not hide what is wrong with the others: whoever mends them gets one list. */
function checkReadableStages(input: unknown, text: StoryText, faults: Faults): void {
  const readable = Readable.safeParse(input);
  if (!readable.success) return;
  readable.data.stages.forEach((each, index) => {
    const stage = Stage.safeParse(each);
    if (stage.success) checkStage(stage.data, readable.data.drawings, text, faults.at('stages', index));
  });
}

function checkOrder(staging: Staging, paragraphs: readonly StagedParagraph[], faults: Faults): void {
  const wanted = paragraphs.map((paragraph) => paragraph.id);
  const given = staging.stages.flatMap((stage) => stage.beats.map((beat) => beat.p));
  const missing = wanted.filter((id) => !given.includes(id));
  const strange = given.filter((id) => !wanted.includes(id));
  if (missing.length > 0) faults.at('stages').add(`these paragraphs have no picture: ${missing.join(', ')}`);
  if (strange.length > 0) faults.at('stages').add(`these paragraphs do not exist: ${strange.join(', ')}`, wanted);
  if (missing.length === 0 && strange.length === 0) {
    faults
      .at('stages')
      .need(given.join() === wanted.join(), `the beats must follow the paragraphs, each once: ${wanted.join(', ')}`);
  }
}

/** What a beat shows, for the question whether a label has something to stand beside. */
function shownIn(stage: Stage, beat: number): readonly string[] {
  switch (stage.kind) {
    case 'scene':
      return [...(visibleIn(stage)[beat] ?? [])];
    case 'map':
      return stage.beats[beat]?.show ?? [];
    case 'sketch':
      return [];
  }
}

function checkWords(
  stage: Stage,
  paragraphs: ReadonlyMap<string, StagedParagraph>,
  whole: string,
  faults: Faults,
): void {
  stage.beats.forEach((beat, index) => {
    const where = faults.at('beats', index);
    if (beat.number !== undefined) {
      const text = paragraphs.get(beat.p)?.text ?? '';
      const said = saysNumber(text, beat.number) && saysWords(text, beat.number);
      where.at('number').need(said, `the paragraph does not say ${beat.number}`);
    }
    if (!('label' in beat) || beat.label === undefined) return;
    const shown = shownIn(stage, index);
    where.at('label', 'on').need(shown.includes(beat.label.on), `"${beat.label.on}" is not in this picture`, shown);
    where
      .at('label', 'text')
      .need(
        saysWords(whole, beat.label.text) && !/[.!?:;]/u.test(beat.label.text),
        `a label is a name or a date from the text, and "${beat.label.text}" is not`,
      );
  });
}

const tooStill = `the picture stays still for more than ${STAGE_LIMITS.holdsInARow} paragraphs: show something`;
const sameAs = (one: Stage['beats'][number], other: Stage['beats'][number]): boolean =>
  JSON.stringify({ ...one, p: '' }) === JSON.stringify({ ...other, p: '' });

/** A scene moves something in every paragraph, or says with `hold` that it does not. A map or a sketch that stays is told again as it was. */
function checkChanges(stage: Stage, faults: Faults): void {
  let still = 0;
  stage.beats.forEach((beat, index) => {
    const before = stage.beats[index - 1];
    if (before === undefined || ('shot' in beat && beat.shot === 'hold')) return;
    still = sameAs(beat, before) ? still + 1 : 0;
    const where = faults.at('beats', index);
    if (stage.kind === 'scene')
      where.need(still === 0, 'this picture is the same as the one before: show what this paragraph tells');
    else where.need(still <= STAGE_LIMITS.holdsInARow, tooStill);
  });
}

/** The thread stands in a picture, and is yellow wherever it stands. */
function checkThread({ thread, stages }: Staging, faults: Faults): void {
  const shown = stages.some((stage) => stage.beats.some((_, beat) => threadIn(stage, beat, thread)));
  faults.at('thread').need(shown, `no picture shows "${thread}"`);
  stages.forEach((stage, index) => {
    if (stage.kind !== 'scene') return;
    const thing = stage.things[thread];
    if (thing === undefined) return;
    if ('is' in thing) {
      const entry: ThingEntry = THINGS[thing.is];
      faults
        .at('stages', index, 'things', thread)
        .need(
          entry.canBeThread === true,
          `"${thing.is}" has nothing yellow on it: make another thing the thread, or show it as one of these`,
          THREAD_THINGS,
        );
    }
  });
}

/**
 * A story is best when the yellow thing is in its first picture and in its last. That is craft: a story that begins or ends on something else is
 * not wrong, so it is no fault of `checkStaging`.
 */
export function frameFaults({ thread, stages }: Staging): readonly Fault[] {
  const [first, last] = [stages[0], stages.at(-1)];
  const faults = new Faults();
  const where = faults.at('thread');
  if (first !== undefined)
    where.need(threadIn(first, 0, thread), `the first picture does not show "${thread}"; the story begins with it`);
  if (last !== undefined)
    where.need(
      threadIn(last, last.beats.length - 1, thread),
      `the last picture does not show "${thread}"; the story ends with it`,
    );
  return faults.all();
}

function threadIn(stage: Stage, beat: number, thread: string): boolean {
  if (stage.kind === 'sketch') return stage.thread;
  const shot: SceneBeat['shot'] | null = stage.kind === 'scene' ? (stage.beats[beat]?.shot ?? null) : null;
  return shot !== 'share' && shownIn(stage, beat).includes(thread);
}
