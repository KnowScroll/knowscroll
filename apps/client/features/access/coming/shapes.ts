/**
 * What a drawing is made of, as plain data: the web paints it on a 2D canvas and a phone as SVG (`drawing.web.tsx`, `drawing.tsx`), so
 * there is one drawing and not two. Paths are SVG path strings; every number is in px of the page.
 */

/** Colour stops: offset, `#rrggbb`, opacity. */
type Stops = readonly (readonly [offset: number, colour: string, alpha: number])[];

export type Paint =
  | { readonly colour: string; readonly alpha?: number }
  | { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly stops: Stops }
  | { readonly centre: readonly [number, number]; readonly radius: number; readonly stops: Stops };

export type Shape =
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly fill?: Paint;
      readonly stroke?: { readonly paint: Paint; readonly width: number };
      /** Adds its light to what is under it. SVG has no such mode: a phone lays it over, which on the dark looks nearly the same. */
      readonly light?: boolean;
    }
  | {
      readonly kind: 'dot';
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly colour: string;
      readonly alpha: number;
    }
  | {
      readonly kind: 'group';
      readonly shapes: readonly Shape[];
      /** Only what is inside this path shows. */
      readonly within?: string;
      /** The shapes are drawn around 0,0, scaled, turned (radians) and moved to x,y. */
      readonly at?: { readonly x: number; readonly y: number; readonly turn: number; readonly scale: number };
    };

const n = (value: number): string => value.toFixed(2);

export const rect = (x: number, y: number, w: number, h: number): string =>
  `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;

export function ellipse(x: number, y: number, rx: number, ry: number, turn = 0): string {
  const dx = Math.cos(turn) * rx;
  const dy = Math.sin(turn) * rx;
  const arc = `A${n(rx)} ${n(ry)} ${n((turn * 180) / Math.PI)} 0 1`;
  return `M${n(x - dx)} ${n(y - dy)}${arc} ${n(x + dx)} ${n(y + dy)}${arc} ${n(x - dx)} ${n(y - dy)}z`;
}

export const circle = (x: number, y: number, r: number): string => ellipse(x, y, r, r);

export const roundRect = (x: number, y: number, w: number, h: number, r: number): string => {
  const corner = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${corner(r, r)}v${n(h - 2 * r)}${corner(-r, r)}h${n(2 * r - w)}${corner(-r, -r)}v${n(2 * r - h)}${corner(r, -r)}z`;
};

/** A path from a letter and its numbers: `line('M', 0, 0, 'L', 5, 5)`. */
export const line = (...parts: readonly (string | number)[]): string =>
  parts.map((part) => (typeof part === 'number' ? n(part) : part)).join(' ');

type Path = Extract<Shape, { readonly kind: 'path' }>;

export const fill = (d: string, paint: Paint | string, more?: Pick<Path, 'light' | 'stroke'>): Path => ({
  kind: 'path',
  d,
  fill: typeof paint === 'string' ? { colour: paint } : paint,
  ...more,
});

export const outline = (d: string, width: number, paint: Paint): Path => ({
  kind: 'path',
  d,
  stroke: { paint, width },
});

export const down = (y0: number, y1: number, stops: Stops): Paint => ({ from: [0, y0], to: [0, y1], stops });

/** A soft light: bright in the middle, gone at `r`. */
export const glow = (x: number, y: number, r: number, colour: string, alpha: number): Path =>
  fill(
    circle(x, y, r),
    {
      centre: [x, y],
      radius: r,
      stops: [
        [0, colour, Math.min(1, alpha)],
        [0.35, colour, Math.min(1, alpha) * 0.38],
        [1, colour, 0],
      ],
    },
    { light: true },
  );
