import type { Drawing } from '../drawing.js';
import type { Stage, Staging } from '../language.js';
import { benchAt, prepareBench, type PreparedBench } from './bench.js';
import type { Picture, StageFrame } from './frame.js';
import { mapAt, prepareMap, type PreparedMap } from './map.js';
import { clamp } from './measure.js';
import { prepareScene, sceneAt, type PreparedScene } from './scene.js';
import { prepareSketch, sketchAt, type PreparedSketch } from './sketch.js';

type PreparedStage =
  | { readonly kind: 'scene'; readonly scene: PreparedScene }
  | { readonly kind: 'map'; readonly map: PreparedMap }
  | { readonly kind: 'bench'; readonly bench: PreparedBench }
  | { readonly kind: 'sketch'; readonly sketch: PreparedSketch };

/** A staging that has been thought through once, so that a frame costs only sums. */
export interface PreparedStaging {
  readonly stages: readonly { readonly first: number; readonly beats: number; readonly stage: PreparedStage }[];
  readonly beats: number;
}

function prepareStage(stage: Stage, drawings: readonly Drawing[], thread: string): PreparedStage {
  switch (stage.kind) {
    case 'scene':
      return { kind: 'scene', scene: prepareScene(stage, drawings, thread) };
    case 'map':
      return { kind: 'map', map: prepareMap(stage, thread) };
    case 'bench':
      return { kind: 'bench', bench: prepareBench(stage, thread) };
    case 'sketch':
      return { kind: 'sketch', sketch: prepareSketch(stage) };
  }
}

export function prepareStaging(staging: Staging): PreparedStaging {
  let first = 0;
  const stages = staging.stages.map((stage) => {
    const prepared = { first, beats: stage.beats.length, stage: prepareStage(stage, staging.drawings, staging.thread) };
    first += stage.beats.length;
    return prepared;
  });
  return { stages, beats: first };
}

function frameOf(stage: PreparedStage, position: number, slide: number): StageFrame {
  switch (stage.kind) {
    case 'scene':
      return sceneAt(stage.scene, position, slide);
    case 'map':
      return mapAt(stage.map, position);
    case 'bench':
      return benchAt(stage.bench, position);
    case 'sketch':
      return sketchAt(stage.sketch, position);
  }
}

/** The paper starts to tear when the old paragraph leaves the reading line and is gone when the new one reaches it. */
const TEAR = { from: 0.22, to: 0.8 } as const;

/** On the cover the title stands where a big number would. The number comes when the title has gone. */
const NUMBER_COMES = { from: 0.55, to: 0.95 } as const;
function underTitle<Frame extends StageFrame>(frame: Frame, position: number): Frame {
  if (frame.number === null || position >= NUMBER_COMES.to) return frame;
  const here = clamp((position - NUMBER_COMES.from) / (NUMBER_COMES.to - NUMBER_COMES.from), 0, 1);
  return { ...frame, number: here === 0 ? null : { ...frame.number, alpha: frame.number.alpha * here } };
}

/**
 * What the reader sees at a reading position. 0 is the cover, 1 the first paragraph with a picture, 1.5 half way to the second. The
 * cover shows the first picture: the reader comes in through it.
 */
export function pictureAt(staging: PreparedStaging, position: number, slide = 0): Picture {
  const beat = clamp(position - 1, 0, staging.beats - 1);
  const at = staging.stages.findLastIndex((stage) => stage.first <= beat);
  const stage = staging.stages[at];
  if (stage === undefined) throw new Error('a staging without stages');
  const inside = beat - stage.first;
  const under = underTitle(frameOf(stage.stage, inside, slide), position);
  const next = staging.stages[at + 1];
  const leaving = inside - (stage.beats - 1);
  if (next === undefined || leaving <= TEAR.from) return { under, over: null };
  const torn = clamp((leaving - TEAR.from) / (TEAR.to - TEAR.from), 0, 1);
  const frame = frameOf(next.stage, 0, slide);
  return torn === 1 ? { under: frame, over: null } : { under, over: { frame, torn } };
}
