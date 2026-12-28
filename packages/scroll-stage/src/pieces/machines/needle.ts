import { line, type Spot } from '../../pen/marks.js';
import type { DrawPiece } from '../look.js';
import { bodyColour, cutColour, edged, RIM } from '../rim.js';
import { rimColour, trace } from './metal.js';

/** A sewing machine's needle: the thick shank above, the long blade with its groove, the eye just over the point. */
export const drawNeedle: DrawPiece = (pen, { width, height, thread, seed }) => {
  const [top, foot] = [-height / 2, height / 2];
  const shank = Math.max(1.6, width / 2 - RIM * 0.6);
  const blade = Math.max(1.1, shank * 0.5);
  // The blade swells where the eye goes through it, so that the eye is wide enough to be seen.
  const swell = Math.max(2.4, shank * 0.9);
  const eyeHigh = Math.max(3.5, height * 0.085);
  const eyeTop = foot - height * 0.11 - eyeHigh;
  const eyeWide = swell * 0.48;
  const outline: readonly Spot[] = [
    [-blade, top + height * 0.27],
    [-blade, eyeTop - eyeHigh * 1.3],
    [-swell, eyeTop],
    [-swell, eyeTop + eyeHigh],
    [-blade, foot - height * 0.06],
    [0, foot],
    [blade * 0.6, foot - height * 0.045],
    [swell, eyeTop + eyeHigh],
    [swell, eyeTop],
    // The hollow above the eye on the far side, where the thread of the other hook passes.
    [blade * 0.45, eyeTop - eyeHigh * 0.55],
    [blade, eyeTop - eyeHigh * 1.6],
    [blade, top + height * 0.27],
  ];
  const eye: readonly Spot[] = [
    [-eyeWide, eyeTop + eyeWide],
    [0, eyeTop],
    [eyeWide, eyeTop + eyeWide],
    [eyeWide, eyeTop + eyeHigh - eyeWide],
    [0, eyeTop + eyeHigh],
    [-eyeWide, eyeTop + eyeHigh - eyeWide],
  ];
  // The rim goes round the outside only: a rim inside the eye would close it.
  pen.beginPath();
  trace(pen, outline);
  pen.stroke(rimColour(thread), RIM * 2);
  trace(pen, eye, true);
  pen.fill(bodyColour(thread));
  // The shank is clamped in the machine: round at the top, a shoulder down to the blade.
  edged(
    pen,
    [
      [-shank * 0.55, top],
      [shank * 0.55, top],
      [shank, top + height * 0.035],
      [shank, top + height * 0.23],
      [blade, top + height * 0.29],
      [-blade, top + height * 0.29],
      [-shank, top + height * 0.23],
      [-shank, top + height * 0.035],
    ],
    thread,
    seed,
  );
  const ink = cutColour(thread);
  if (width < 7) return;
  line(
    pen,
    [
      [0, top + height * 0.3],
      [0, eyeTop - 1.5],
    ],
    ink,
    Math.min(1.4, blade * 0.4),
  );
  line(
    pen,
    [
      [-shank * 0.55, top + height * 0.04],
      [-shank * 0.55, top + height * 0.22],
    ],
    ink,
    Math.min(1.4, shank * 0.3),
  );
};
