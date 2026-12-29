import { STAGE_WIDTH, type Picture, type StageFrame } from '@knowscroll/scroll-model/stage';
import { chance } from '../pen/numbers.js';
import { PAST_EDGE } from '../pen/paint-across.js';
import type { Pen } from '../pen/pen.js';
import { PAPER } from '../pen/tones.js';
import { drawGround } from '../places/ground.js';
import { drawBench, drawBenchLabel } from './draw-bench.js';
import { drawMap } from './draw-map.js';
import { drawScene, drawSceneGround } from './draw-scene.js';
import { drawSketch } from './draw-sketch.js';
import type { FrameView } from './view.js';

function drawStage(pen: Pen, frame: StageFrame, view: FrameView): void {
  switch (frame.kind) {
    case 'scene':
      return drawScene(pen, frame, view);
    case 'map':
      return drawMap(pen, frame, view);
    case 'bench':
      return drawBench(pen, frame, view);
    case 'sketch':
      return drawSketch(pen, frame, view);
  }
}

function drawStageGround(pen: Pen, frame: StageFrame, view: FrameView): void {
  switch (frame.kind) {
    case 'scene':
      return drawSceneGround(pen, frame, view);
    case 'map':
      return drawGround(pen, 'grass', '#3A3F45', 40);
    case 'bench':
      drawGround(pen, 'bare', '#3A3F45', 40);
      return drawBenchLabel(pen, frame);
    case 'sketch':
      return drawGround(pen, 'bare', '#3A3F45', 40);
  }
}

/** The torn edge comes in from the right. `ahead` is how far the white paper shows before the new picture. */
function tearPath(pen: Pen, torn: number, above: number, ahead: number): void {
  const edge = STAGE_WIDTH + 20 - torn * (STAGE_WIDTH + 42) - ahead;
  pen.beginPath();
  pen.moveTo(STAGE_WIDTH + 28, -above - 5);
  for (let step = 0; step <= 40; step += 1) {
    const y = -above - 5 + ((above + 6) * step) / 40;
    pen.lineTo(edge + Math.sin(step * 1.1) * 4 + (chance(step) - 0.5) * 6, y);
  }
  pen.lineTo(STAGE_WIDTH + 28, 1);
  pen.closePath();
}

/**
 * Draws what the reader sees now. The pen stands with the ground at y 0 and the left edge of the picture at x 0, one unit to a unit;
 * nothing is drawn above `view.above`.
 */
export function drawPicture(pen: Pen, { under, over }: Picture, view: FrameView): void {
  pen.save();
  pen.beginPath();
  pen.rect(-PAST_EDGE, -view.above, STAGE_WIDTH + 2 * PAST_EDGE, view.above + 1);
  pen.clip();
  drawStage(pen, under, view);
  if (over !== null) {
    tearPath(pen, over.torn, view.above, 5);
    pen.fill(PAPER);
    pen.save();
    tearPath(pen, over.torn, view.above, 0);
    pen.clip();
    drawStage(pen, over.frame, view);
    pen.restore();
  }
  pen.restore();
  drawStageGround(pen, over !== null && over.torn > 0.5 ? over.frame : under, view);
}
