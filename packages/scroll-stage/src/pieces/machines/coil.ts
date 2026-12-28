import { line, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { DrawPiece } from '../look.js';
import { cutColour } from '../rim.js';
import { alongLonger, wire } from './metal.js';

/** Always as many turns, so that a shorter box presses them together. */
const TURNS = 8;

/** A coiled spring seen a little from the side: the far half of every turn behind, the near half before it. */
export const drawCoil: DrawPiece = (pen, look) => {
  const { thread } = look;
  alongLonger(pen, look, (long, short) => {
    const thick = Math.max(1.6, Math.min(4.6, short * 0.11));
    const radius = Math.max(0.5, short / 2 - thick / 2 - 1.3);
    const end = Math.min(long * 0.08, 7);
    const pitch = (long - end * 2) / TURNS;
    const lean = Math.min(pitch * 0.14, radius * 0.22);
    /** Turn 0 starts at the top; `at` runs from 0 to TURNS. The near half slants along the spring, the far half comes back steeply. */
    const spot = (at: number): Spot => {
      const part = at - Math.floor(at);
      const along = Math.floor(at) + (part < 0.5 ? part * 1.5 : 0.75 + (part - 0.5) * 0.5);
      return [-long / 2 + end + pitch * along + Math.sin(at * TAU) * lean, -Math.cos(at * TAU) * radius];
    };
    const arc = (from: number): readonly Spot[] => Array.from({ length: 11 }, (_, step) => spot(from + step / 20));
    // Far halves run from the foot of a turn to the top of the next one.
    for (let turn = 0; turn < TURNS; turn += 1) wire(pen, arc(turn + 0.5), thick * 0.66, thread);
    for (let turn = 0; turn < TURNS; turn += 1) {
      const near = arc(turn);
      wire(pen, near, thick, thread);
      line(pen, near.slice(2, 7), cutColour(thread), Math.min(0.9, thick * 0.25));
    }
    for (const way of [-1, 1] as const) {
      const from = spot(way < 0 ? 0 : TURNS);
      wire(pen, [from, [(way * long) / 2 - way, from[1] * 0.2]], thick, thread);
    }
  });
};
