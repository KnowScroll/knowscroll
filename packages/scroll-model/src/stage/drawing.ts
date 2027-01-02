import { z } from '../zod.js';
import { LOOK, LOOK_OF_LINE, Paths } from './marks.js';

/** An outline or a line that stands still, on the sheet of a sketch. */
export const StillMark = z.discriminatedUnion('ink', [
  z.strictObject({ ink: z.literal('fill'), ...LOOK, paths: Paths }),
  z.strictObject({ ink: z.literal('line'), ...LOOK_OF_LINE, paths: Paths }),
]);
export type StillMark = z.infer<typeof StillMark>;
export const MARKS_OF_THING = 100;

export const DrawingId = z.string().regex(/^[a-z][a-z0-9-]{1,38}\.v[1-9]\d{0,2}$/u);

/** One object made for the library because it had none: drawn once by a small program, looked at, kept under an id and a version. */
export const Drawing = z.strictObject({
  id: DrawingId,
  /** For the description: "a brass diving helmet". */
  words: z.string().min(3).max(200),
  /** How it compares with a grown-up of 46 units, so that the layout can stand them side by side. */
  height: z.number().min(6).max(300),
  rest: z.enum(['ground', 'water', 'table', 'air']),
  marks: z.array(StillMark).min(1).max(MARKS_OF_THING),
});
export type Drawing = z.infer<typeof Drawing>;

export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The smallest room that holds all of these. */
export const boundsAround = (all: readonly Bounds[]): Bounds => ({
  left: Math.min(...all.map(({ left }) => left)),
  right: Math.max(...all.map(({ right }) => right)),
  top: Math.min(...all.map(({ top }) => top)),
  bottom: Math.max(...all.map(({ bottom }) => bottom)),
});

/** How far these paths reach, x and y in turn in halves of a unit. A path may hold more values than a function takes as arguments. */
function boundsOfPaths(paths: readonly (readonly number[])[]): Bounds {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const path of paths)
    path.forEach((value, index) => {
      const at = value / 2;
      if (index % 2 === 0) [left, right] = [Math.min(left, at), Math.max(right, at)];
      else [top, bottom] = [Math.min(top, at), Math.max(bottom, at)];
    });
  return { left, top, right, bottom };
}

/** The part of the sheet that a thing fills, in units of the sheet. A line reaches half its width past its points. */
export const boundsOf = (marks: readonly StillMark[]): Bounds =>
  boundsAround(
    marks.map((mark) => {
      const beyond = mark.ink === 'line' ? mark.width / 2 : 0;
      const { left, top, right, bottom } = boundsOfPaths(mark.paths);
      return { left: left - beyond, top: top - beyond, right: right + beyond, bottom: bottom + beyond };
    }),
  );
