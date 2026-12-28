import { THINGS, type ThingEntry } from '../catalogue/index.js';
import type { Stroke } from '../drawing.js';
import { Staging, type SceneBeat, type Stage } from '../language.js';
import { checkBench } from './bench.js';
import { Faults, type Fault, type StagedParagraph } from './fault.js';
import { checkMap } from './map.js';
import { saysNumber, saysWords } from './said.js';
import { checkScene, THREAD_THINGS, visibleIn } from './scene.js';

export type { Fault, StagedParagraph } from './fault.js';

export type Checked =
  { readonly ok: true; readonly staging: Staging } | { readonly ok: false; readonly faults: readonly Fault[] };

/** Checks everything code can know about a staging: its shape, its names, and that no word or number in it is missing from the text. */
export function checkStaging(input: unknown, title: string, paragraphs: readonly StagedParagraph[]): Checked {
  const parsed = Staging.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      faults: parsed.error.issues.map((issue) => ({ at: issue.path.join('.'), problem: issue.message })),
    };
  }
  const staging = parsed.data;
  const faults = new Faults();
  const byId = new Map(paragraphs.map((paragraph) => [paragraph.id, paragraph]));
  const whole = [title, ...paragraphs.map((paragraph) => paragraph.text)].join('\n');
  checkOrder(staging, paragraphs, faults);
  staging.stages.forEach((stage, index) => {
    const where = faults.at('stages', index);
    switch (stage.kind) {
      case 'scene':
        checkScene(stage, staging.drawings, byId, where);
        break;
      case 'map':
        checkMap(stage, byId, whole, where);
        break;
      case 'bench':
        checkBench(stage, where);
    }
    checkWords(stage, byId, whole, where);
    checkChanges(stage, where);
  });
  checkThread(staging, faults);
  const list = faults.all();
  return list.length === 0 ? { ok: true, staging } : { ok: false, faults: list };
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
      where.at('number').need(saysNumber(text, beat.number), `the paragraph does not say ${beat.number}`);
    }
    if (beat.label === undefined) return;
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
  const shot: SceneBeat['shot'] | null = stage.kind === 'scene' ? (stage.beats[beat]?.shot ?? null) : null;
  return shot !== 'share' && shownIn(stage, beat).includes(thread);
}
