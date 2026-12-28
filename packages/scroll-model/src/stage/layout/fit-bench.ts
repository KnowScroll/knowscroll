import type { Bounds, Point, Stroke } from '../drawing.js';
import type { BenchBeat, BenchPart, BenchStage, Move } from '../language.js';
import { boundsOfPart } from './bench-part.js';

/** How much of the sheet an object fills once it is fitted, and how little it may fill before it is. */
const FILLED = 88;
const TOO_SMALL = 78;
const MIDDLE_OF_SHEET = 50;

/** Makes the object larger about its own middle, and brings that middle to the middle of the sheet. */
interface Fit {
  readonly times: number;
  readonly x: number;
  readonly y: number;
}
const tidy = (value: number): number => Math.round(value * 10) / 10;
const sized = (fit: Fit, value: number): number => tidy(value * fit.times);
const placed = ({ times, x, y }: Fit, [across, down]: Point): Point => [
  tidy(MIDDLE_OF_SHEET + (across - x) * times),
  tidy(MIDDLE_OF_SHEET + (down - y) * times),
];

function fittedStroke(fit: Fit, stroke: Stroke): Stroke {
  switch (stroke.draw) {
    case 'shape':
    case 'smooth':
    case 'line':
      return { ...stroke, points: stroke.points.map((point) => placed(fit, point)) };
    case 'bar':
    case 'cut':
      return { ...stroke, from: placed(fit, stroke.from), to: placed(fit, stroke.to) };
    case 'circle':
    case 'ring':
      return { ...stroke, at: placed(fit, stroke.at), r: sized(fit, stroke.r) };
  }
}
const fittedPart = (fit: Fit, part: BenchPart): BenchPart =>
  'strokes' in part
    ? { ...part, strokes: part.strokes.map((stroke) => fittedStroke(fit, stroke)) }
    : { ...part, at: placed(fit, part.at), size: [sized(fit, part.size[0]), sized(fit, part.size[1])] };

function fittedMove(fit: Fit, move: Move): Move {
  switch (move.do) {
    case 'slide':
      return { ...move, right: sized(fit, move.right), down: sized(fit, move.down) };
    case 'grow':
      return { ...move, size: [sized(fit, move.size[0]), sized(fit, move.size[1])] };
    case 'bend':
      return { ...move, points: move.points.map((point) => placed(fit, point)) };
    case 'turn':
    case 'become':
    case 'show':
    case 'hide':
      return move;
  }
}
const fittedBeat = (fit: Fit, beat: BenchBeat): BenchBeat =>
  beat.moves === undefined ? beat : { ...beat, moves: beat.moves.map((move) => fittedMove(fit, move)) };

const around = (all: readonly Bounds[]): Bounds => ({
  left: Math.min(...all.map(({ left }) => left)),
  right: Math.max(...all.map(({ right }) => right)),
  top: Math.min(...all.map(({ top }) => top)),
  bottom: Math.max(...all.map(({ bottom }) => bottom)),
});

/**
 * A model thinks well about what lies in what, and badly about how large the whole is. An object that leaves half of the sheet empty is
 * drawn larger, with everything it does, so that it can be read on a phone.
 */
export function fitBench(stage: BenchStage): BenchStage {
  const { left, right, top, bottom } = around(stage.parts.map(boundsOfPart));
  const reach = Math.max(right - left, bottom - top);
  if (reach >= TOO_SMALL || reach <= 0) return stage;
  const fit = { times: FILLED / reach, x: (left + right) / 2, y: (top + bottom) / 2 };
  return {
    ...stage,
    parts: stage.parts.map((part) => fittedPart(fit, part)),
    beats: stage.beats.map((beat) => fittedBeat(fit, beat)),
  };
}
