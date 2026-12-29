import { z } from '../zod.js';

/** What a model draws with: outlines and lines on a sheet, in the few tones of the stage. A sketch is made of them, and a single thing too. */

/** The sheet a drawing program draws on. In a sketch its lower edge lies just above the ground. */
export const SKETCH_SHEET = { width: 412, height: 340 } as const;
const POINTS_IN_PATH = 400;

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
const Path = z.array(z.number().int().min(-2000).max(2000)).min(4).max(POINTS_IN_PATH);
export const PATHS_IN_MARK = 24;
export const Paths = z.array(Path).min(1).max(PATHS_IN_MARK);
/** How a mark looks, wherever it lies. */
export const LOOK = {
  tone: z.enum(SKETCH_TONES),
  /** Lighter than full: steam, a shadow, what lies behind glass. */
  light: z.number().min(0.05).max(0.95).optional(),
};
export const LOOK_OF_LINE = { ...LOOK, width: z.number().min(0.5).max(60), dashed: z.boolean().optional() };
