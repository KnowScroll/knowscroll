import type { Fault } from '@knowscroll/scroll-model/admission';
import type { SketchDrawing, SketchStage, Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from '../ask.js';
import { lookAt, type Eyes, type Looked } from '../look-at-pictures.js';
import { badness, pictureFaults } from '../picture-check.js';
import type { StageWriterInput } from '../stage-writer.js';
import { CANVAS } from './record-program.js';
import { askForSketch, askToMendSketch, programOf, readSketch, type SketchToDraw } from './sketch-writer.js';

/** A sketch that was drawn for this story, and what the eye made of it. */
export interface MadeSketch {
  /** What was asked for. The same words get the same drawing again. */
  readonly asked: string;
  /** Null when no program could be put right: then the story has to do without it. */
  readonly drawn: { readonly drawing: SketchDrawing; readonly looked: Looked } | null;
  readonly faults: readonly Fault[];
}

/** How often a sketch that somebody saw wrong is drawn again, and how good it has to be to stop before that. */
const REPAIRS = ['1', '2', '3'] as const;
const GOOD_ENOUGH = 1;

const askedOf = ({ drawing: _, ...stage }: SketchStage): string =>
  JSON.stringify([stage.sheet, stage.words, stage.thread, stage.beats.map(({ p, shows }) => [p, shows])]);
const withDrawing = (stage: SketchStage, drawing: SketchDrawing): SketchStage => ({ ...stage, drawing });

/** Draws one sketch and looks at it, until the eye finds it right. A repair that makes it worse is thrown away. */
async function drawSketch(
  ask: Ask,
  eyes: Eyes,
  story: StageWriterInput,
  staging: Staging,
  stage: SketchStage,
  name: string,
): Promise<MadeSketch> {
  const wanted: SketchToDraw = { stage, story };
  const alone = (drawing: SketchDrawing): Staging => ({
    ...staging,
    stages: [withDrawing(stage, drawing)],
    drawings: [],
  });
  const write = (step: string, request = askForSketch(wanted)) =>
    askOnce(ask, {
      name: step,
      request,
      read: async (reply) => {
        const order = { program: programOf(reply), pictures: stage.beats.length, canvas: CANVAS };
        return readSketch(await eyes.record(order), wanted);
      },
      mend: (reply, faults) => askToMendSketch(wanted, programOf(reply), faults),
    });
  const asked = askedOf(stage);
  const first = await write(name);
  if (!first.result.ok) return { asked, drawn: null, faults: first.result.faults };
  const looked = await lookAt(ask, eyes, story, alone(first.result.value), `${name}-0`, null);
  let best = { answer: first.answer, drawing: first.result.value, looked };
  for (const round of REPAIRS) {
    if (badness(best.looked.verdicts) <= GOOD_ENOUGH) break;
    const faults = pictureFaults(alone(best.drawing), best.looked.seen, best.looked.verdicts).map((fault, index) => ({
      ...fault,
      at: fault.at.replace(/^.*\.beats\.(\d+).*$/u, 'u = $1') || String(index),
    }));
    const next = await write(`${name}-seen-${round}`, askToMendSketch(wanted, programOf(best.answer), faults));
    if (!next.result.ok) continue;
    const again = await lookAt(ask, eyes, story, alone(next.result.value), `${name}-${round}`, best.looked);
    if (badness(again.verdicts) < badness(best.looked.verdicts))
      best = { answer: next.answer, drawing: next.result.value, looked: again };
  }
  return { asked, drawn: { drawing: best.drawing, looked: best.looked }, faults: [] };
}

/** Draws every sketch of a staging that nobody has drawn yet. `name` tells this round of drawing from the others. */
export async function drawSketches(
  ask: Ask,
  eyes: Eyes,
  story: StageWriterInput,
  staging: Staging,
  known: readonly MadeSketch[],
  name: string,
): Promise<{ readonly staging: Staging; readonly made: readonly MadeSketch[] }> {
  const made: MadeSketch[] = [];
  const stages: Staging['stages'] = [];
  for (const stage of staging.stages) {
    if (stage.kind !== 'sketch') {
      stages.push(stage);
      continue;
    }
    const asked = askedOf(stage);
    const sketch =
      known.find((each) => each.asked === asked) ??
      (await drawSketch(ask, eyes, story, staging, stage, `sketch-${name}-${stage.beats[0]?.p ?? ''}`));
    made.push(sketch);
    stages.push(sketch.drawn === null ? stage : withDrawing(stage, sketch.drawn.drawing));
  }
  return { staging: { ...staging, stages }, made };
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
