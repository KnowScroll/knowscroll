import { dot, ring } from '../../pen/marks.js';
import { mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { DrawThing } from '../look.js';
import {
  drawFingers,
  drawPalmAndThumb,
  drawSleeve,
  drawWrapping,
  indexBones,
  joints,
  thumbBones,
  type Show,
} from './draw.js';
import { blendHands, HAND_POSES, type HandPose } from './poses.js';

function placeHand(pen: Pen, { wrist, axis }: HandPose): void {
  pen.translate(wrist[0], wrist[1]);
  pen.rotate((axis * Math.PI) / 180);
}

/** A coin held between the first finger and the thumb. */
function drawCoin(pen: Pen, pose: HandPose, weight: number, { ink, paper, mid }: Tones): void {
  if (weight <= 0) return;
  const finger = joints(pose.fingers[0], indexBones)[3];
  const thumb = joints(pose.thumb, thumbBones)[3];
  const x = mix(finger[0], thumb[0], 0.5) + 6;
  const y = mix(finger[1], thumb[1], 0.5);
  pen.save();
  pen.fade(weight);
  dot(pen, x, y, 12.4, ink);
  dot(pen, x, y, 10.8, paper);
  ring(pen, x, y, 7.4, 1.1, ink);
  ring(pen, x, y, 3.4, 0.9, mid);
  pen.restore();
}

/** Draws something in the hand's own frame, faded and slid in from the side by how far the clasp has come. */
function inHand(pen: Pen, pose: HandPose, draw: () => void): void {
  pen.save();
  placeHand(pen, pose);
  draw();
  pen.restore();
}

/** The other person's arm and palm, coming in from the right: a mirror of this one, a little lower. */
function drawOtherArm(pen: Pen, pose: HandPose, weight: number, tones: Tones): void {
  if (weight <= 0) return;
  const show: Show = { palm: 0, nails: 1 };
  pen.save();
  pen.fade(weight);
  pen.translate((1 - weight) * 40, 4);
  pen.scale(-1, 1);
  drawSleeve(pen, pose.elbow, pose.wrist, 'braid', tones);
  inHand(pen, pose, () => drawPalmAndThumb(pen, pose, show, tones));
  pen.restore();
}

export const hand: DrawThing = (pen, look) => {
  const { tones } = look;
  const shaking = look.is('shaking');
  const holding = look.is('holding');
  const open = look.is('open');
  const blended = blendHands([
    [HAND_POSES.open, open],
    [HAND_POSES.holding, holding],
    [HAND_POSES.pointing, look.is('pointing')],
    [HAND_POSES.shaking, shaking],
  ]);
  // Two clasped hands go up and down together; the elbows stay where they are.
  const pump = Math.sin(look.time * 7) * 3.4 * shaking;
  const pose: HandPose = { ...blended, wrist: [blended.wrist[0], blended.wrist[1] + pump] };
  const show: Show = { palm: open, nails: 1 - open };
  // From the back: this arm's fingers, then the other arm, then this palm, then the other hand's fingers round it.
  inHand(pen, pose, () => drawFingers(pen, pose, show, tones));
  drawOtherArm(pen, pose, shaking, tones);
  drawSleeve(pen, pose.elbow, pose.wrist, 'shirt', tones);
  inHand(pen, pose, () => {
    drawCoin(pen, pose, holding, tones);
    drawPalmAndThumb(pen, pose, show, tones);
  });
  if (shaking <= 0) return;
  pen.save();
  pen.fade(shaking);
  pen.translate((1 - shaking) * 40, 0);
  inHand(pen, pose, () => drawWrapping(pen, tones));
  pen.restore();
};
