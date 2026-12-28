import { dot, ring, type Spot } from '../../pen/marks.js';
import { mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { cutColour } from '../rim.js';
import { circle, pierced, pin } from './metal.js';

/** The thread wound on the bobbin, seen from the end: turn lies on turn, and one loose end hangs off. */
function wound(pen: Pen, radius: number, hub: number, colour: string): void {
  if (radius <= hub + 0.5) return;
  dot(pen, 0, 0, radius + 1.2, INK);
  dot(pen, 0, 0, radius, colour);
  for (let turn = hub + 3; turn < radius - 1.5; turn += 3.6) ring(pen, 0, 0, turn, 0.7, WARM[2]);
  // A few turns lie across the others, as they do on a real spool.
  for (let cross = 0; cross < 4 && radius > hub + 8; cross += 1) {
    const angle = cross * 1.7 + 0.4;
    pen.beginPath();
    pen.arc(Math.cos(angle) * radius * 0.45, Math.sin(angle) * radius * 0.45, radius * 0.5, angle - 1, angle + 1);
    pen.stroke(WARM[2], 0.8);
  }
  pen.beginPath();
  pen.arc(0, 0, radius * 0.86, -2.6, -1.5);
  pen.stroke('rgba(255,252,240,.8)', Math.min(2.4, radius * 0.1));
}

/** A small spool seen from its end: a metal cheek with holes in it, and the thread wound between the cheeks. */
export const drawBobbin: DrawPiece = (pen, { width, thread, is }) => {
  const radius = width / 2 - 1.6;
  const hub = radius * 0.26;
  // Through the holes of the cheek one sees what lies behind.
  const holes =
    radius < 12
      ? []
      : Array.from({ length: 5 }, (_, index): readonly Spot[] => {
          const angle = (index / 5) * TAU - TAU / 4;
          return circle(Math.cos(angle) * radius * 0.63, Math.sin(angle) * radius * 0.63, radius * 0.19);
        });
  pierced(pen, circle(0, 0, radius), holes, thread);
  if (radius > 12) ring(pen, 0, 0, radius - 3, 1, cutColour(thread));
  const thickness = mix(radius * 0.74, hub, is('empty'));
  const colour = thread ? YELLOW : CREAM;
  wound(pen, thickness, hub, colour);
  // The loose end runs off the wound thread and hangs down to the edge.
  if (thickness > hub + 2) {
    pen.beginPath();
    pen.moveTo(thickness, 0);
    pen.bezierCurveTo(radius * 1.02, radius * 0.2, radius * 0.6, radius * 0.66, radius * 0.72, radius * 0.7);
    pen.stroke(INK, 3.4);
    pen.stroke(colour, 1.8);
  }
  pin(pen, 0, 0, Math.max(2, hub), thread);
};
