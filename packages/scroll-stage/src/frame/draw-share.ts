import { STAGE_WIDTH, type SceneFrame } from '@knowscroll/scroll-model/stage';
import type { Pen } from '../pen/pen.js';
import { PAPER } from '../pen/tones.js';
import type { FrameView } from './view.js';

/** A hundred people, some of them inside the light. */
export function drawShare(pen: Pen, share: NonNullable<SceneFrame['share']>, { above }: FrameView): void {
  pen.save();
  pen.fade(share.alpha);
  pen.beginPath();
  pen.rect(0, -above, STAGE_WIDTH, above);
  pen.fill(PAPER);
  pen.restore();
}
