import { z } from '../zod.js';

/**
 * How one thing works, drawn for this story. A model writes a small drawing program, the making runs it once in a closed browser, and what
 * it drew is kept here: outlines, lines and names, one course for each paragraph. No program ever reaches a reader. The layout moves every
 * mark from its course in one paragraph to its course in the next, and our own pen inks it.
 */

/** The sheet a program draws on. Its lower edge lies just above the ground. */
export const SKETCH_SHEET = { width: 412, height: 340 } as const;
export const SKETCH_LIMITS = { marks: 180, namesAtOnce: 3, nameLetters: 20, points: 400 } as const;

/** `ink` to `pale` go from black to paper; `thread` is the yellow of the story. */
export const SKETCH_TONES = [
  'ink',
  'dark',
  'grey',
  'sand',
  'pale',
  'deep',
  'water',
  'flesh',
  'rust',
  'thread',
  'gold',
] as const;
export type SketchTone = (typeof SKETCH_TONES)[number];

/** x and y in turn, in halves of a unit. Whole numbers keep a document small, and nobody sees a quarter of a unit. */
const Path = z.array(z.number().int().min(-2000).max(2000)).min(4).max(SKETCH_LIMITS.points);
/** The paths of a mark in one paragraph; the number of an earlier paragraph in which it lay the same; or nothing, when it is not there. */
const Course = z.union([z.array(Path).min(1).max(24), z.number().int().min(0), z.null()]);
export type Course = z.infer<typeof Course>;

const markBase = {
  tone: z.enum(SKETCH_TONES),
  /** Lighter than full: steam, a shadow, what lies behind glass. */
  light: z.number().min(0.05).max(0.95).optional(),
  courses: z.array(Course).min(1),
};
export const SketchMark = z.discriminatedUnion('ink', [
  z.strictObject({ ink: z.literal('fill'), ...markBase }),
  z.strictObject({
    ink: z.literal('line'),
    width: z.number().min(0.5).max(60),
    dashed: z.boolean().optional(),
    ...markBase,
  }),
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
