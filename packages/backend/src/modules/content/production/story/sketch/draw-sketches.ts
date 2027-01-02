import { SCROLL_SIZE } from '@knowscroll/scroll-model';
import type { Fault } from '@knowscroll/scroll-model/admission';
import type { SketchDrawing, SketchStage, Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, orAsBefore, ROOM, type Ask } from '../ask.js';
import type { Eyes, Looked } from '../look-at-pictures.js';
import { badness, pictureFaults } from '../picture-check.js';
import type { StoryToShow } from '../stage-writer.js';
import { CANVAS } from './record-program.js';
import { checkSketches, type SketchedPage, type SketchedPages } from './sketch-check.js';
import { askForSketch, askToMendSketch, programOf, readSketch, weightOf, type SketchToDraw } from './sketch-writer.js';

/** A sketch that was drawn for this story, and what the check made of it. */
export interface MadeSketch {
  /** What was asked for. The same words get the same drawing again. */
  readonly asked: string;
  /** Null when no program could be put right: then the story has to do without it. */
  readonly drawn: { readonly program: string; readonly drawing: SketchDrawing; readonly looked: Looked } | null;
  readonly faults: readonly Fault[];
}

/** How often a sketch that shows it wrong is drawn again, and how good it has to be to stop before that. */
const REPAIRS = ['1', '2', '3'] as const;
const GOOD_ENOUGH = 1;

const askedOf = ({ sheet, words, thread, beats }: SketchToDraw['stage']): string =>
  JSON.stringify([sheet, words, thread, beats.map(({ p, shows }) => [p, shows])]);
const pagesOf = ({ beats }: SketchToDraw['stage'], program: string): SketchedPages =>
  Object.fromEntries(
    beats.map(({ p, shows }, picture): [string, SketchedPage] => [
      p,
      { sketch: beats[0]?.p ?? p, program, picture, shows },
    ]),
  );
const withDrawing = (stage: SketchStage, drawing: SketchDrawing): SketchStage => ({ ...stage, drawing });

/** Draws one sketch and has it checked, until it is right. A repair that makes it worse is thrown away. */
async function drawSketch(
  ask: Ask,
  eyes: Eyes,
  wanted: SketchToDraw,
  staging: Staging,
  name: string,
): Promise<MadeSketch> {
  const { stage } = wanted;
  const alone = (drawing: SketchDrawing): Staging => ({
    ...staging,
    stages: [{ ...stage, drawing }],
    drawings: [],
  });
  const write = (step: string, request = askForSketch(wanted)) => {
    let slips: 'told' | 'let-pass' = 'told';
    return askOnce(ask, {
      name: step,
      request,
      read: async (reply) => {
        const order = { program: programOf(reply), pictures: stage.beats.length, canvas: CANVAS };
        const read = readSketch(await eyes.record(order), wanted, slips);
        slips = 'let-pass';
        return read;
      },
      mend: (reply, faults) => askToMendSketch(wanted, programOf(reply), faults),
    });
  };
  const check = async (answer: string, drawing: SketchDrawing, step: string): Promise<Looked> => {
    const verdicts = await checkSketches(ask, `right-${step}`, wanted.story, pagesOf(stage, programOf(answer)));
    const stills = await eyes.draw(alone(drawing));
    return {
      stills: new Map(stills.map(({ paragraph, drawing }) => [paragraph, drawing])),
      seen: {},
      verdicts,
    };
  };
  const asked = askedOf(stage);
  const first = await write(name);
  if (!first.result.ok) return { asked, drawn: null, faults: first.result.faults };
  const drawing = first.result.value;
  const looked = await orAsBefore(null, () => check(first.answer, drawing, `${name}-0`));
  if (looked === null)
    return { asked, drawn: null, faults: [{ at: 'the sketch', problem: 'nobody could say whether it is right' }] };
  let best = { answer: first.answer, drawing, looked };
  for (const round of REPAIRS) {
    if (badness(best.looked.verdicts) <= GOOD_ENOUGH || eyes.questionsLeft() < ROOM.pictures) break;
    const faults = pictureFaults(alone(best.drawing), best.looked.seen, best.looked.verdicts).map((fault, index) => ({
      ...fault,
      at: fault.at.replace(/^.*\.beats\.(\d+).*$/u, 'u = $1') || String(index),
    }));
    const next = await write(`${name}-seen-${round}`, askToMendSketch(wanted, programOf(best.answer), faults));
    if (!next.result.ok) continue;
    const drawing = next.result.value;
    const again = await orAsBefore(null, () => check(next.answer, drawing, `${name}-${round}`));
    if (again !== null && badness(again.verdicts) < badness(best.looked.verdicts))
      best = { answer: next.answer, drawing, looked: again };
  }
  return {
    asked,
    drawn: { program: programOf(best.answer), drawing: best.drawing, looked: best.looked },
    faults: [],
  };
}

/** What the words of a Scroll and its pictures from the library take in its document, at the most. */
const WORDS_BYTES = 16 * 1024;
/**
 * What one sketch may weigh: an equal share of the room that the words and the things made for this story leave, so that a finished story always
 * fits into its document.
 */
export const shareOf = ({ stages, drawings }: Staging): number =>
  Math.floor(
    (SCROLL_SIZE.bytes - WORDS_BYTES - weightOf(drawings)) /
      Math.max(2, stages.filter(({ kind }) => kind === 'sketch').length),
  );

/** Draws every sketch of a staging that nobody has drawn yet. `name` tells this round of drawing from the others. */
export async function drawSketches(
  ask: Ask,
  eyes: Eyes,
  story: StoryToShow,
  staging: Staging,
  known: readonly MadeSketch[],
  name: string,
): Promise<{ readonly staging: Staging; readonly made: readonly MadeSketch[] }> {
  const made: MadeSketch[] = [];
  const stages: Staging['stages'] = [];
  let before: string | null = null;
  const bytes = shareOf(staging);
  for (const stage of staging.stages) {
    if (stage.kind !== 'sketch') {
      stages.push(stage);
      continue;
    }
    const asked = askedOf(stage);
    const sketch: MadeSketch =
      known.find((each) => each.asked === asked && weightOf(each.drawn?.drawing) <= bytes) ??
      (await drawSketch(
        ask,
        eyes,
        { stage, story, before, bytes },
        staging,
        `sketch-${name}-${stage.beats[0]?.p ?? ''}`,
      ));
    before = sketch.drawn?.program ?? before;
    made.push(sketch);
    stages.push(sketch.drawn === null ? stage : withDrawing(stage, sketch.drawn.drawing));
  }
  return { staging: { ...staging, stages }, made };
}

/** Which program drew which page of this staging. */
export function sketchedPages(staging: Staging, made: readonly MadeSketch[]): SketchedPages {
  const sketches = staging.stages.filter((stage) => stage.kind === 'sketch');
  return sketches.reduce<SketchedPages>((all, stage) => {
    const asked = askedOf(stage);
    const program = made.find((each) => each.asked === asked)?.drawn?.program;
    return program === undefined ? all : { ...all, ...pagesOf(stage, program) };
  }, {});
}

/** A sketch that could not be drawn has to leave the story. */
export const undrawn = (made: readonly MadeSketch[]): readonly Fault[] =>
  made.flatMap(({ asked, drawn, faults }) =>
    drawn === null
      ? [
          {
            at: `the sketch of ${String((JSON.parse(asked) as unknown[])[1])}`,
            problem: `it could not be drawn (${faults.map(({ problem }) => problem).join('; ')}). Say it with fewer and larger parts, or show the same moments with things from the list`,
          },
        ]
      : [],
  );
