import { z } from '../zod.js';

/**
 * The small drawing language: one object on a sheet of 100 by 100, `0,0` at the top left, its foot at 100. It draws the things the
 * library lacks and the parts of a bench. The words stay few on purpose: our own code adds the cut lines, the paper and the colours,
 * so that a model draws outlines and not a style.
 */
export const DRAWING_LIMITS = { strokes: 24, points: 24 } as const;

const coordinate = z.number().min(-10).max(110);
export const Point = z.tuple([coordinate, coordinate]);
export type Point = z.infer<typeof Point>;
const Points = z.array(Point).min(3).max(DRAWING_LIMITS.points);

/** `ink` is black, `pale` is cut away to paper, `mid` is a grey wash, `water` and `flesh` are the two quiet colours, `thread` is the yellow. */
export const TONES = ['ink', 'pale', 'mid', 'water', 'flesh', 'thread'] as const;
export type Tone = (typeof TONES)[number];
const tone = z.enum(TONES).default('ink');

export const Stroke = z.discriminatedUnion('draw', [
  /** A closed outline with straight edges. */
  z.strictObject({ draw: z.literal('shape'), points: Points, tone }),
  /** A closed outline with round edges. */
  z.strictObject({ draw: z.literal('smooth'), points: Points, tone }),
  z.strictObject({ draw: z.literal('circle'), at: Point, r: z.number().min(0.5).max(60), tone }),
  z.strictObject({
    draw: z.literal('ring'),
    at: Point,
    r: z.number().min(1).max(60),
    width: z.number().min(0.5).max(20),
    tone,
  }),
  /** A straight thick stroke. */
  z.strictObject({ draw: z.literal('bar'), from: Point, to: Point, width: z.number().min(0.5).max(40), tone }),
  /** A bent line: a thread, a wire, a pipe. */
  z.strictObject({
    draw: z.literal('line'),
    points: z.array(Point).min(2).max(DRAWING_LIMITS.points),
    width: z.number().min(0.5).max(20),
    tone,
  }),
  /** A thin line carved into black. */
  z.strictObject({ draw: z.literal('cut'), from: Point, to: Point }),
]);
export type Stroke = z.infer<typeof Stroke>;

const DrawingId = z.string().regex(/^[a-z][a-z0-9-]{1,38}\.v[1-9]\d{0,2}$/u);

/** One object made for the library because it had none: drawn once, looked at, kept under an id and a version. */
export const Drawing = z.strictObject({
  id: DrawingId,
  /** For the description: "a brass diving helmet". */
  words: z.string().min(3).max(200),
  /** How it compares with a grown-up of 46 units, so that the layout can stand them side by side. */
  height: z.number().min(6).max(300),
  rest: z.enum(['ground', 'water', 'table', 'air']),
  strokes: z.array(Stroke).min(2).max(DRAWING_LIMITS.strokes),
});
export type Drawing = z.infer<typeof Drawing>;
export { DrawingId };

const pointsOf = (stroke: Stroke): readonly Point[] => {
  switch (stroke.draw) {
    case 'shape':
    case 'smooth':
    case 'line':
      return stroke.points;
    case 'bar':
    case 'cut':
      return [stroke.from, stroke.to];
    case 'circle':
    case 'ring':
      return [
        [stroke.at[0] - stroke.r, stroke.at[1] - stroke.r],
        [stroke.at[0] + stroke.r, stroke.at[1] + stroke.r],
      ];
  }
};

export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The part of the 100 by 100 sheet that the strokes really use. */
export function boundsOf(strokes: readonly Stroke[]): Bounds {
  const points = strokes.flatMap(pointsOf);
  const across = points.map((point) => point[0]);
  const down = points.map((point) => point[1]);
  return { left: Math.min(...across), top: Math.min(...down), right: Math.max(...across), bottom: Math.max(...down) };
}

/** The smallest room that holds all of these. */
export const boundsAround = (all: readonly Bounds[]): Bounds => ({
  left: Math.min(...all.map(({ left }) => left)),
  right: Math.max(...all.map(({ right }) => right)),
  top: Math.min(...all.map(({ top }) => top)),
  bottom: Math.max(...all.map(({ bottom }) => bottom)),
});
