import type { Pen } from '../../pen/pen.js';
import { INK, PAPER } from '../../pen/tones.js';
import { stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';

/** The one bent wire: three straight runs nested in one another, joined by round bends. */
function wire(pen: Pen, colour: string, width: number, lift: number): void {
  const bend = (x: number, y: number, radius: number, side: 1 | -1): void => {
    // A half turn at one end, drawn as two curves so that it stays round.
    pen.bezierCurveTo(x + side * radius * 0.55, y - radius, x + side * radius, y - radius * 0.55, x + side * radius, y);
    pen.bezierCurveTo(x + side * radius, y + radius * 0.55, x + side * radius * 0.55, y + radius, x, y + radius);
  };
  pen.beginPath();
  pen.moveTo(16, -9.4 + lift);
  pen.lineTo(-20, -9.4 + lift);
  // Left end of the inner loop, going up.
  pen.bezierCurveTo(-25, -9.4 + lift, -25, -16.6 + lift, -20, -16.6 + lift);
  pen.lineTo(21, -16.6 + lift);
  bend(21, -11.3 + lift, 5.3, 1);
  pen.lineTo(21, -6 + lift);
  pen.lineTo(-22, -6 + lift);
  pen.bezierCurveTo(-35, -6 + lift, -35, -20 + lift, -22, -20 + lift);
  pen.lineTo(23, -20 + lift);
  bend(23, -11.3 + lift, 8.7, 1);
  pen.moveTo(23, -2.6 + lift);
  pen.lineTo(-14, -2.6 + lift);
  pen.stroke(colour, width);
}

/** A paperclip lying down, large enough to see that it is one piece of wire. */
export const paperclip: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  threadGlow(pen, stuff, 0, -12, 40);
  if (stuff.thread) wire(pen, INK, 4.4, 0);
  wire(pen, stuff.body, stuff.thread ? 2.6 : 2.9, 0);
  wire(pen, stuff.thread ? PAPER : stuff.cut, 0.55, -0.65);
};
