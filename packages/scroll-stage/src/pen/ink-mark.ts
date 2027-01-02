import type { SketchMarkFrame, SketchTone } from '@knowscroll/scroll-model/stage';
import { cuts, line, shape, type Gouge, type Spot } from './marks.js';
import { chance } from './numbers.js';
import type { Pen } from './pen.js';
import { FLESH, GOLD, INK, PAPER, RUST, WARM, WATER, YELLOW } from './tones.js';

const COLOURS: Readonly<Record<SketchTone, string>> = {
  ink: INK,
  dark: WARM[2],
  grey: WARM[1],
  sand: WARM[0],
  pale: PAPER,
  deep: '#33404F',
  water: WATER,
  flesh: FLESH,
  rust: RUST,
  thread: YELLOW,
  gold: GOLD,
};
type Path = readonly Spot[];
type Room = Readonly<Record<'left' | 'right' | 'top' | 'bottom', number>>;

/** A black shape smaller than this has no room for cuts. */
const LEAST_CARVED = 420;
const MOST_CUTS = 14;
/** A thread on black needs an edge of its own, or it is lost. */
const EDGE_OF_THREAD = 1.6;

function trace(pen: Pen, paths: readonly Path[]): void {
  pen.beginPath();
  for (const path of paths) {
    path.forEach((spot, index) => {
      if (index === 0) pen.moveTo(...spot);
      else pen.lineTo(...spot);
    });
    pen.closePath();
  }
}

/** Pale cuts along a large black shape: they make a flat outline look carved, whoever drew it. They lie along its longer side. */
function carve(pen: Pen, paths: readonly Path[], room: Room, seed: number): void {
  const spots = paths.flat();
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)];
  const [left, top] = [Math.max(room.left, Math.min(...xs)), Math.max(room.top, Math.min(...ys))];
  const [width, height] = [Math.min(room.right, Math.max(...xs)) - left, Math.min(room.bottom, Math.max(...ys)) - top];
  if (width <= 0 || height <= 0 || width * height < LEAST_CARVED) return;
  const lies = width > height;
  const count = Math.min(MOST_CUTS, 2 + Math.round((width * height) / 800));
  const gouges = Array.from({ length: count }, (_, index): Gouge => {
    const [along, aside] = [chance(seed + index), chance(seed + index * 3 + 1)];
    const length = (lies ? width : height) * (0.1 + 0.2 * chance(seed + index * 7));
    return lies
      ? [left + along * width * 0.8, top + aside * height, length, 0.8 + aside * 0.7, 0]
      : [left + aside * width, top + along * height * 0.8, length, 0.8 + aside * 0.7, Math.PI / 2];
  });
  pen.save();
  trace(pen, paths);
  pen.clip();
  cuts(pen, WARM[1], gouges);
  pen.restore();
}

/** Inks one outline or line that a model drew, as if our own hand had cut it. Nothing outside `room` is carved. */
export function inkMark(pen: Pen, { tone, alpha, line: stroke, paths, seed }: SketchMarkFrame, room: Room): void {
  const colour = COLOURS[tone];
  pen.save();
  if (alpha < 1) pen.fade(alpha);
  if (stroke !== null) {
    const dash = stroke.dashed ? [stroke.width * 3, stroke.width * 2.4] : undefined;
    for (const path of paths) {
      if (tone === 'thread' && dash === undefined) line(pen, path, INK, stroke.width + EDGE_OF_THREAD);
      line(pen, path, colour, stroke.width, dash);
    }
  } else {
    const [only] = paths;
    if (paths.length === 1 && only !== undefined) shape(pen, only, colour, 0.6, seed);
    else {
      trace(pen, paths);
      pen.fill(colour);
    }
    if (tone === 'ink') carve(pen, paths, room, seed * 31);
  }
  pen.restore();
}
