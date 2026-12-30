import type { Drawing } from '../drawing.js';
import type { Stage, Staging, ThreadColour } from '../language.js';
import type { Picture, StageFrame } from './frame.js';
import { mapAt, prepareMap, type PreparedMap } from './map.js';
import { clamp } from './measure.js';
import { prepareScene, sceneAt, type PreparedScene } from './scene.js';
import { prepareSketch, sketchAt, type PreparedSketch } from './sketch.js';

type PreparedStage =
  | { readonly kind: 'scene'; readonly scene: PreparedScene }
  | { readonly kind: 'map'; readonly map: PreparedMap }
  | { readonly kind: 'sketch'; readonly sketch: PreparedSketch };

/** A staging that has been thought through once, so that a frame costs only sums. */
export interface PreparedStaging {
  readonly stages: readonly { readonly first: number; readonly beats: number; readonly stage: PreparedStage }[];
  readonly beats: number;
  readonly colour: ThreadColour;
}

function prepareStage(stage: Stage, drawings: readonly Drawing[], thread: string): PreparedStage {
  switch (stage.kind) {
    case 'scene':
      return { kind: 'scene', scene: prepareScene(stage, drawings, thread) };
    case 'map':
      return { kind: 'map', map: prepareMap(stage, thread) };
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
  return { stages, beats: first, colour: staging.colour };
}

function frameOf(stage: PreparedStage, position: number, slide: number, titled = 0): StageFrame {
  switch (stage.kind) {
    case 'scene':
      return sceneAt(stage.scene, position, slide);
    case 'map':
      return mapAt(stage.map, position, titled);
    case 'sketch':
      return sketchAt(stage.sketch, position, titled);
  }
}

/** The paper starts to tear when the old paragraph leaves the reading line and is gone when the new one reaches it. */
const TEAR = { from: 0.22, to: 0.8 } as const;

/**
 * On the cover the title stands where a big number would, or the moon, and where a sketch or a map may reach that has the whole height.
 * They come when the title has gone, and the sketch and the map grow to their full size.
 */
const TITLE_GOES = { from: 0.55, to: 0.95 } as const;
/** 1 while the title of the cover stands over the picture, 0 when it has gone. */
const titledAt = (position: number): number =>
  1 - clamp((position - TITLE_GOES.from) / (TITLE_GOES.to - TITLE_GOES.from), 0, 1);

function underTitle(frame: StageFrame, titled: number): StageFrame {
  if (titled === 0) return frame;
  const here = 1 - titled;
  const number = frame.number === null || here === 0 ? null : { ...frame.number, alpha: frame.number.alpha * here };
  switch (frame.kind) {
    case 'scene':
      return { ...frame, number, titled, sky: { ...frame.sky, risen: frame.sky.risen * here } };
    case 'map':
    case 'sketch':
      return { ...frame, number };
  }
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
  const { colour } = staging;
  const titled = titledAt(position);
  const under = underTitle(frameOf(stage.stage, inside, slide, titled), titled);
  const next = staging.stages[at + 1];
  const leaving = inside - (stage.beats - 1);
  if (next === undefined || leaving <= TEAR.from) return { colour, under, over: null };
  const torn = clamp((leaving - TEAR.from) / (TEAR.to - TEAR.from), 0, 1);
  const frame = frameOf(next.stage, 0, slide);
  return torn === 1 ? { colour, under: frame, over: null } : { colour, under, over: { frame, torn } };
}
