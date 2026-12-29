import { z } from '../zod.js';
import { LOOK, LOOK_OF_LINE, Paths } from './marks.js';

/**
 * How one thing works, drawn for this story. A model writes a small drawing program, the making runs it once in a closed browser, and what
 * it drew is kept here: outlines, lines and names, one course for each paragraph. No program ever reaches a reader. The layout moves every
 * mark from its course in one paragraph to its course in the next, and our own pen inks it.
 */

export const SKETCH_LIMITS = { marks: 180, namesAtOnce: 3, nameLetters: 20 } as const;

/** The paths of a mark in one paragraph; the number of an earlier paragraph in which it lay the same; or nothing, when it is not there. */
const Course = z.union([Paths, z.number().int().min(0), z.null()]);
export type Course = z.infer<typeof Course>;

const courses = z.array(Course).min(1);
export const SketchMark = z.discriminatedUnion('ink', [
  z.strictObject({ ink: z.literal('fill'), ...LOOK, courses }),
  z.strictObject({ ink: z.literal('line'), ...LOOK_OF_LINE, courses }),
]);
export type SketchMark = z.infer<typeof SketchMark>;

/** The word for a part, and the middle of the word on the sheet, in halves of a unit. */
export const SketchName = z.strictObject({
  text: z.string().min(1).max(SKETCH_LIMITS.nameLetters),
  at: z.tuple([z.number().int(), z.number().int()]),
});
export type SketchName = z.infer<typeof SketchName>;

/** The drawing of a sketch: every mark in the order it is laid down, and the names of each paragraph. */
export const SketchDrawing = z.strictObject({
  marks: z.array(SketchMark).min(1).max(SKETCH_LIMITS.marks),
  names: z.array(z.array(SketchName).max(SKETCH_LIMITS.namesAtOnce)).min(1),
});
export type SketchDrawing = z.infer<typeof SketchDrawing>;

/** The paths of a mark in this paragraph, or null when it is not there. */
export function pathsAt({ courses }: SketchMark, beat: number): readonly (readonly number[])[] | null {
  const course = courses[beat] ?? null;
  if (typeof course !== 'number') return course;
  const earlier = courses[course];
  return Array.isArray(earlier) ? earlier : null;
}
