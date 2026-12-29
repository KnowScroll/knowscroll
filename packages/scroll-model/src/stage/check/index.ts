import { z } from '../../zod.js';
import { THINGS, type ThingEntry } from '../catalogue/index.js';
import { Drawing, type Stroke } from '../drawing.js';
import { Stage, Staging, type SceneBeat } from '../language.js';
import { checkBench } from './bench.js';
import { Faults, type Fault, type StagedParagraph } from './fault.js';
import { checkMap } from './map.js';
import { saysNumber, saysWords } from './said.js';
import { checkScene, THREAD_THINGS, visibleIn } from './scene.js';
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
    case 'bench':
      checkBench(stage, faults);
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
    case 'bench':
      return stage.parts.map((part) => part.id);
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

const sameAs = (one: Stage['beats'][number], other: Stage['beats'][number]): boolean =>
  JSON.stringify({ ...one, p: '' }) === JSON.stringify({ ...other, p: '' });

/** Every paragraph moves something, or says with `hold` that it does not. */
function checkChanges(stage: Stage, faults: Faults): void {
  stage.beats.forEach((beat, index) => {
    const before = stage.beats[index - 1];
    if (before === undefined) return;
    if ('shot' in beat && beat.shot === 'hold') return;
    const still = sameAs(beat, before);
    const instead = stage.kind === 'scene' ? 'change something, or use hold' : 'move or show something';
    faults.at('beats', index).need(!still, `this picture is the same as the one before: ${instead}`);
  });
}

const usesYellow = (strokes: readonly Stroke[]): boolean =>
  strokes.some((stroke) => 'tone' in stroke && stroke.tone === 'thread');

/** The yellow thing is in the first and the last picture, and nothing else is yellow. */
function checkThread(staging: Staging, faults: Faults): void {
  const { thread, stages } = staging;
  const where = faults.at('thread');
  const first = stages[0];
  const last = stages.at(-1);
  if (first === undefined || last === undefined) return;
  where.need(threadIn(first, 0, thread), `the first picture does not show "${thread}"; the story begins with it`);
  where.need(
    threadIn(last, last.beats.length - 1, thread),
    `the last picture does not show "${thread}"; the story ends with it`,
  );
  stages.forEach((stage, index) => {
    if (stage.kind === 'bench') {
      for (const part of stage.parts) {
        // A ready piece turns yellow by itself when it is the thread.
        if ('is' in part) continue;
        const right = usesYellow(part.strokes) === (part.id === thread);
        faults
          .at('stages', index, 'parts', part.id)
          .need(
            right,
            part.id === thread
              ? 'the thread has no stroke in the tone "thread"'
              : 'only the thread may use the tone "thread"',
          );
      }
    }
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

function threadIn(stage: Stage, beat: number, thread: string): boolean {
  if (stage.kind === 'sketch') return stage.thread;
  const shot: SceneBeat['shot'] | null = stage.kind === 'scene' ? (stage.beats[beat]?.shot ?? null) : null;
  return shot !== 'share' && shownIn(stage, beat).includes(thread);
}
