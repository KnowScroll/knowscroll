import { PATHS_IN_MARK, SKETCH_SHEET } from '@knowscroll/scroll-model/stage';
import { boxAround } from './box.js';
import { colourOf, type Colour } from './colour.js';
import { crossingsOf, isOnSheet, outlineOnSheet } from './cut-to-sheet.js';
import type { Command } from './record-program.js';

/** From canvas commands to marks: every outline and line with its points on the sheet, whatever turns and shifts put it there. */
export type Spot = readonly [x: number, y: number];
export type Path = readonly Spot[];
export interface Mark {
  /** The place in the program that made it, and how often that place had made one before in this picture. */
  readonly key: string;
  readonly ink: 'fill' | 'line';
  readonly colour: Colour;
  readonly width: number;
  readonly dashed: boolean;
  readonly paths: readonly Path[];
}
export interface Word {
  readonly text: string;
  /** The middle of the word. */
  readonly at: Spot;
}
export interface DrawnPicture {
  readonly marks: readonly Mark[];
  readonly words: readonly Word[];
}
export interface Replayed extends DrawnPicture {
  /** What there is far too much of, for whoever wrote the program. Then nothing of the picture is kept. */
  readonly tooMuch: string | null;
}

/**
 * Where we stop drawing. Of 3,500 pictures of kept programs that were not refused as too many shapes, none had more than 180 marks, 17,500 corners, or 710
 * corners in one path. The work of all later steps grows with these numbers, some of it with their square.
 */
const MOST = { marks: 1000, corners: 40_000, inPath: 4000 } as const;

type Matrix = readonly [number, number, number, number, number, number];
interface Hand {
  readonly matrix: Matrix;
  readonly fill: string;
  readonly line: string;
  readonly width: number;
  readonly alpha: number;
  readonly dashed: boolean;
  readonly letters: number;
  readonly align: string;
}
const AT_REST: Hand = {
  matrix: [1, 0, 0, 1, 0, 0],
  fill: '#000000',
  line: '#000000',
  width: 1,
  alpha: 1,
  dashed: false,
  letters: 10,
  align: 'left',
};

const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const after = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
];

/** Enough corners for a circle that nobody sees them. Those that make no difference are taken out later. */
const CORNERS_OF_CIRCLE = 36;
const CORNERS_OF_BEND = 10;
const WHOLE = Math.PI * 2;
/** About how wide a letter is, as a share of its height. */
const LETTER = 0.55;

/** One picture being drawn: the hand with its ink, and the path it is on. */
class Sheet {
  private hand: Hand = AT_REST;
  private readonly kept: Hand[] = [];
  private paths: Spot[][] = [];
  private pen: Spot = [0, 0];
  private readonly made = new Map<string, number>();
  private corners = 0;
  readonly marks: Mark[] = [];
  readonly words: Word[] = [];
  tooMuch: string | null = null;

  private on(x: number, y: number): Spot {
    const [a, b, c, d, e, f] = this.hand.matrix;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  private start(x: number, y: number): void {
    this.paths.push([this.on(x, y)]);
    this.pen = [x, y];
  }
  private to(x: number, y: number): void {
    const path = this.paths.at(-1);
    if (path === undefined) this.start(x, y);
    else path.push(this.on(x, y));
    this.pen = [x, y];
  }
  private bend(at: (share: number) => Spot): void {
    for (let step = 1; step <= CORNERS_OF_BEND; step += 1) this.to(...at(step / CORNERS_OF_BEND));
  }
  private round(middle: Spot, [wide, high]: Spot, turn: number, [from, end]: Spot, back: boolean): void {
    let sweep = end - from;
    if (Math.abs(sweep) >= WHOLE) sweep = back ? -WHOLE : WHOLE;
    else if (back && sweep > 0) sweep -= WHOLE;
    else if (!back && sweep < 0) sweep += WHOLE;
    const corners = Math.max(4, Math.ceil((Math.abs(sweep) / WHOLE) * CORNERS_OF_CIRCLE));
    for (let step = 0; step <= corners; step += 1) {
      const angle = from + (sweep * step) / corners;
      const [u, v] = [Math.cos(angle) * wide, Math.sin(angle) * high];
      this.to(middle[0] + u * Math.cos(turn) - v * Math.sin(turn), middle[1] + u * Math.sin(turn) + v * Math.cos(turn));
    }
  }
  private box(x: number, y: number, width: number, height: number): Spot[] {
    return [this.on(x, y), this.on(x + width, y), this.on(x + width, y + height), this.on(x, y + height)];
  }
  /** What would be too much if these were drawn as well. A path that is inked twice counts twice. */
  private excessWith(paths: readonly Path[]): string | null {
    this.corners += paths.reduce((sum, path) => sum + path.length, 0);
    if (this.marks.length >= MOST.marks)
      return `it draws more than ${String(MOST.marks)} shapes; a hundred is plenty, so make it simpler`;
    if (paths.some((path) => path.length > MOST.inPath))
      return `one of its lines has more than ${String(MOST.inPath)} corners; draw it with far fewer`;
    if (this.corners > MOST.corners)
      return `its shapes have more than ${String(MOST.corners)} corners in all; draw it with fewer and simpler shapes`;
    return null;
  }
  private mark(place: string, ink: Mark['ink'], drawn: readonly Path[]): void {
    const paths = drawn.filter((path) => path.length > (ink === 'fill' ? 2 : 1));
    const colour = colourOf(ink === 'fill' ? this.hand.fill : this.hand.line);
    if (colour === null) return;
    this.tooMuch = this.excessWith(paths);
    if (this.tooMuch !== null) return;
    const [a, b, c, d] = this.hand.matrix;
    // Fifty hairs drawn in one stroke are more than one mark holds.
    for (let from = 0; from < paths.length; from += PATHS_IN_MARK) {
      const times = (this.made.get(place) ?? 0) + 1;
      this.made.set(place, times);
      this.marks.push({
        key: `${place}#${String(times)}`,
        ink,
        colour: { ...colour, alpha: Math.min(1, colour.alpha * this.hand.alpha) },
        width: this.hand.width * Math.sqrt(Math.abs(a * d - b * c)),
        dashed: this.hand.dashed,
        paths: paths.slice(from, from + PATHS_IN_MARK),
      });
    }
  }
  private word(text: string, x: number, y: number): void {
    const half = (text.length * LETTER * this.hand.letters) / 2;
    const aside = this.hand.align === 'center' ? 0 : ['right', 'end'].includes(this.hand.align) ? -half : half;
    const [atX, atY] = this.on(x, y);
    if (this.hand.alpha > 0.3)
      this.words.push({ text: text.trim(), at: [atX + aside, atY - this.hand.letters * 0.35] });
  }
  private set(name: unknown, value: unknown): void {
    const change = ((): Partial<Hand> => {
      switch (name) {
        case 'fillStyle':
          return { fill: String(value) };
        case 'strokeStyle':
          return { line: String(value) };
        case 'lineWidth':
          return { width: number(value) };
        case 'globalAlpha':
          return { alpha: number(value) };
        case 'font':
          return { letters: Number.parseFloat(/([\d.]+)px/u.exec(String(value))?.[1] ?? '') || AT_REST.letters };
        case 'textAlign':
          return { align: String(value) };
        default:
          return {};
      }
    })();
    this.hand = { ...this.hand, ...change };
  }
  private move(by: Matrix): void {
    this.hand = { ...this.hand, matrix: after(this.hand.matrix, by) };
  }

  take([name, place, ...told]: Command): void {
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = told.map(number);
    const [fromX, fromY] = this.pen;
    switch (name) {
      case 'set':
        return this.set(told[0], told[1]);
      case 'save':
        this.kept.push(this.hand);
        return;
      case 'restore':
        this.hand = this.kept.pop() ?? this.hand;
        return;
      case 'translate':
        return this.move([1, 0, 0, 1, a, b]);
      case 'scale':
        return this.move([a, 0, 0, told.length < 2 ? a : b, 0, 0]);
      case 'rotate':
        return this.move([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]);
      case 'setLineDash':
        this.hand = { ...this.hand, dashed: Array.isArray(told[0]) && told[0].some((length) => length > 0) };
        return;
      case 'beginPath':
        this.paths = [];
        return;
      case 'moveTo':
        return this.start(a, b);
      case 'lineTo':
        return this.to(a, b);
      case 'closePath':
        return this.close();
      case 'quadraticCurveTo':
        return this.bend((t) => [
          (1 - t) ** 2 * fromX + 2 * (1 - t) * t * a + t * t * c,
          (1 - t) ** 2 * fromY + 2 * (1 - t) * t * b + t * t * d,
        ]);
      case 'bezierCurveTo':
        return this.bend((t) => [
          (1 - t) ** 3 * fromX + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * c + t ** 3 * e,
          (1 - t) ** 3 * fromY + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * d + t ** 3 * f,
        ]);
      case 'arc':
        return this.round([a, b], [c, c], 0, [d, e], told[5] === true);
      case 'ellipse':
        return this.round([a, b], [c, d], e, [f, number(told[6])], told[7] === true);
      case 'rect':
        this.paths.push([...this.box(a, b, c, d), this.on(a, b)]);
        return;
      case 'fill':
        return this.mark(place, 'fill', this.paths);
      case 'stroke':
        return this.mark(place, 'line', this.paths);
      case 'fillRect':
        return this.mark(place, 'fill', [this.box(a, b, c, d)]);
      case 'strokeRect':
        return this.mark(place, 'line', [[...this.box(a, b, c, d), this.on(a, b)]]);
      case 'fillText':
        return this.word(String(told[0]), b, c);
    }
  }
  private close(): void {
    const first = this.paths.at(-1)?.[0];
    if (first !== undefined) this.paths.at(-1)?.push(first);
  }
}

/** The lines of one mark, in as many as it takes to hold them. */
const inMarks = (mark: Mark, paths: readonly Path[]): readonly Mark[] =>
  Array.from({ length: Math.ceil(paths.length / PATHS_IN_MARK) }, (_, part) => ({
    ...mark,
    key: part === 0 ? mark.key : `${mark.key}/${String(part)}`,
    paths: paths.slice(part * PATHS_IN_MARK, (part + 1) * PATHS_IN_MARK),
  }));

/**
 * What can be seen of a mark: nothing when it is as good as clear or lies outside the sheet. Ground and water are drawn from beyond one edge to beyond
 * the other, with no corner on the sheet at all; they are cut at its edges, so that whatever is measured later measures the sheet.
 */
function seenOf(mark: Mark): readonly Mark[] {
  const { colour, ink, paths } = mark;
  if (colour.alpha < 0.05) return [];
  if (paths.some((path) => path.some(isOnSheet))) return [mark];
  const cut =
    ink === 'fill' ? paths.map(outlineOnSheet).filter(({ length }) => length > 2) : paths.flatMap(crossingsOf);
  return inMarks(mark, cut);
}

/** A shape over the whole sheet is a background. The sheet has one of its own, and what lies under it cannot be seen. */
function isBackground({ ink, colour, paths }: Mark): boolean {
  const spots = paths.flat();
  if (ink !== 'fill' || colour.alpha <= 0.9 || spots.length >= 8) return false;
  const { left, right, top, bottom } = boxAround(spots);
  const covers = (from: number, to: number, length: number): boolean => from <= length * 0.02 && to >= length * 0.98;
  return covers(left, right, SKETCH_SHEET.width) && covers(top, bottom, SKETCH_SHEET.height);
}

export function replay(commands: readonly Command[]): Replayed {
  const sheet = new Sheet();
  for (const command of commands) {
    sheet.take(command);
    if (sheet.tooMuch !== null) return { marks: [], words: [], tooMuch: sheet.tooMuch };
  }
  const last = sheet.marks.findLastIndex(isBackground);
  return {
    marks: sheet.marks.slice(last + 1).flatMap(seenOf),
    words: sheet.words.filter(({ text }) => text !== ''),
    tooMuch: null,
  };
}
