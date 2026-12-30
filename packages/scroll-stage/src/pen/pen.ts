/**
 * What a drawing may do. It is a small part of a 2D canvas, so that the same drawing runs on a web canvas, on Android as SVG shapes
 * (`RecordingPen`) and in a test. A drawing never sees the canvas itself.
 *
 * Units are stage units: the picture is 412 wide, the ground is at y 0 and up is negative.
 */
export interface Pen {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y?: number): void;
  rotate(radians: number): void;
  /** Makes everything until the next `restore` this much lighter; it multiplies with what is already set. */
  fade(alpha: number): void;

  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void;
  arc(x: number, y: number, radius: number, from: number, to: number, reversed?: boolean): void;
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void;
  rect(x: number, y: number, width: number, height: number): void;
  closePath(): void;
  fill(colour: string): void;
  stroke(colour: string, width: number, dash?: readonly number[]): void;
  /** Keeps everything until the next `restore` inside the current path. */
  clip(): void;

  /** A soft round light: full in the middle, nothing at `radius`. */
  glow(x: number, y: number, radius: number, colour: Rgb, alpha: number): void;
  /** A soft band from nothing at its top to `alpha` at its bottom, or the other way when `alpha` is negative. */
  haze(x: number, y: number, width: number, height: number, colour: Rgb, alpha: number): void;

  text(words: string, x: number, y: number, style: TextStyle): void;

  /**
   * A drawing that never changes under this `key`. A canvas draws it once and copies it after that, so a detailed building costs one
   * copy for each frame. `box` holds all of it; `detail` is how much larger than its natural size it will be seen.
   */
  sprite(key: string, box: SpriteBox, detail: number, draw: (pen: Pen) => void): void;
}

export type Rgb = readonly [red: number, green: number, blue: number];

export interface SpriteBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How far the border around letters reaches, in parts of their size. */
export const LETTER_BORDER = 0.15;

/** `display` is the heavy face of titles and signs, `text` the quiet one of labels. */
export type Face = 'display' | 'text';

export interface TextStyle {
  readonly size: number;
  readonly colour: string;
  readonly align: 'left' | 'center' | 'right';
  readonly face: Face;
  /** A border around the letters in this colour, so that they read on any picture. */
  readonly outline?: string;
}
