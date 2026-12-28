import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import type { Pen, SpriteBox } from '../pen/pen.js';

type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
const STILL: Matrix = [1, 0, 0, 1, 0, 0];
/** Strokes and rounding may reach this far out of a sprite's box. */
const SLACK = 1.5;

const times = (one: Matrix, other: Matrix): Matrix => [
  one[0] * other[0] + one[2] * other[1],
  one[1] * other[0] + one[3] * other[1],
  one[0] * other[2] + one[2] * other[3],
  one[1] * other[2] + one[3] * other[3],
  one[0] * other[4] + one[2] * other[5] + one[4],
  one[1] * other[4] + one[3] * other[5] + one[5],
];

/** What the drawings of one test know about each other: the same key must always mean the same drawing. */
export type KnownSprites = Map<string, string>;

/**
 * A pen that draws nothing and finds what the eye finds late: numbers that are no numbers, a `save` without its `restore`, a sprite that
 * is cut off by its own box, and two different drawings under one key.
 */
export class CheckingPen implements Pen {
  readonly problems: string[] = [];
  /** Everything that was drawn, in words. */
  readonly marks: string[] = [];
  #matrix: Matrix = STILL;
  readonly #kept: Matrix[] = [];
  #path: (readonly [number, number])[] = [];

  constructor(
    readonly known: KnownSprites = new Map(),
    readonly box: (SpriteBox & { readonly key: string }) | null = null,
  ) {}

  finish(): readonly string[] {
    if (this.#kept.length > 0) this.problems.push(`${String(this.#kept.length)} save without restore`);
    return [...new Set(this.problems)];
  }

  #note(name: string, ...values: readonly (number | string | undefined)[]): void {
    if (values.some((value) => typeof value === 'number' && !Number.isFinite(value)))
      this.problems.push(`${name} got a number that is none: ${values.join(' ')}`);
    this.marks.push(
      `${name} ${values.map((value) => (typeof value === 'number' ? value.toFixed(2) : value)).join(' ')}`,
    );
  }
  #point(x: number, y: number): void {
    const [a, b, c, d, e, f] = this.#matrix;
    this.#path.push([a * x + c * y + e, b * x + d * y + f]);
  }
  #paint(): void {
    if (this.box === null) return;
    const { left, top, width, height, key } = this.box;
    // Skies and hills reach out of the picture on purpose: its own edge cuts them, and the ground covers their feet.
    const scenery = width >= STAGE_WIDTH ? 0 : 1;
    for (const [x, y] of this.#path) {
      const out = Math.max(top - y, scenery * Math.max(left - x, x - left - width, y - top - height));
      if (out > SLACK)
        this.problems.push(`the sprite "${key}" is cut off by its box at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }

  save(): void {
    this.#kept.push(this.#matrix);
  }
  restore(): void {
    const before = this.#kept.pop();
    if (before === undefined) this.problems.push('restore without save');
    else this.#matrix = before;
  }
  translate(x: number, y: number): void {
    this.#note('translate', x, y);
    this.#matrix = times(this.#matrix, [1, 0, 0, 1, x, y]);
  }
  scale(x: number, y = x): void {
    this.#note('scale', x, y);
    this.#matrix = times(this.#matrix, [x, 0, 0, y, 0, 0]);
  }
  rotate(radians: number): void {
    this.#note('rotate', radians);
    const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
    this.#matrix = times(this.#matrix, [cos, sin, -sin, cos, 0, 0]);
  }
  fade(alpha: number): void {
    this.#note('fade', alpha);
    if (alpha < 0 || alpha > 1.0001) this.problems.push(`fade got ${String(alpha)}`);
  }

  beginPath(): void {
    this.#path = [];
  }
  moveTo(x: number, y: number): void {
    this.#note('move', x, y);
    this.#point(x, y);
  }
  lineTo(x: number, y: number): void {
    this.#note('line', x, y);
    this.#point(x, y);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.#note('bend', cx, cy, x, y);
    this.#point(x, y);
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void {
    this.#note('curve', ax, ay, bx, by, x, y);
    this.#point(x, y);
  }
  arc(x: number, y: number, radius: number, from: number, to: number, reversed = false): void {
    this.#round(x, y, radius, radius, 0, from, to);
    this.#note('arc', x, y, radius, from, to, String(reversed));
  }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void {
    this.#round(x, y, rx, ry, turn, from, to);
    this.#note('ellipse', x, y, rx, ry, turn, from, to);
  }
  #round(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void {
    // A canvas throws at a negative radius, and then the whole picture is missing.
    if (rx < 0 || ry < 0) this.problems.push('a circle with a negative radius');
    for (let step = 0; step <= 8; step += 1) {
      const angle = from + ((to - from) * step) / 8;
      const [px, py] = [Math.cos(angle) * rx, Math.sin(angle) * ry];
      this.#point(x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn));
    }
  }
  rect(x: number, y: number, width: number, height: number): void {
    this.#note('rect', x, y, width, height);
    this.#point(x, y);
    this.#point(x + width, y + height);
  }
  closePath(): void {
    this.#note('close');
  }
  fill(colour: string): void {
    this.#note('fill', colour);
    this.#paint();
  }
  stroke(colour: string, width: number, dash?: readonly number[]): void {
    this.#note('stroke', colour, width, dash?.join(' '));
    this.#paint();
  }
  clip(): void {
    this.#note('clip');
  }
  glow(...light: Parameters<Pen['glow']>): void {
    this.#note('glow', ...light.map((value) => (typeof value === 'number' ? value : value.join(' '))));
    if (light[2] < 0) this.problems.push('a glow with a negative radius');
  }
  haze(...haze: Parameters<Pen['haze']>): void {
    this.#note('haze', ...haze.map((value) => (typeof value === 'number' ? value : value.join(' '))));
  }
  text(words: string, x: number, y: number): void {
    this.#note('text', words, x, y);
  }

  sprite(key: string, box: SpriteBox, detail: number, draw: (pen: Pen) => void): void {
    this.#note('sprite', key, detail);
    const sheet = new CheckingPen(this.known, { ...box, key });
    draw(sheet);
    this.problems.push(...sheet.finish());
    const drawing = `${JSON.stringify(box)} ${sheet.marks.join('\n')}`;
    const before = this.known.get(key);
    if (before !== undefined && before !== drawing) this.problems.push(`two different drawings are called "${key}"`);
    this.known.set(key, drawing);
  }
}
