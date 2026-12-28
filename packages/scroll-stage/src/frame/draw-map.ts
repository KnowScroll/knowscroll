import { STAGE_WIDTH, type MapFrame } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import { COLD } from '../pen/tones.js';
import { drawWords } from './draw-words.js';
import type { FrameView } from './view.js';

/** Places seen from above. */
export function drawMap(pen: Pen, frame: MapFrame, { above }: FrameView): void {
  pen.beginPath();
  pen.rect(0, -above, STAGE_WIDTH, above + 2);
  pen.fill(COLD[2]);
  for (const name of frame.names) drawWords(pen, name, undefined, COLD[0]);
}
