/**
 * What a bench can be built from: the ready parts of machines, bodies and nature, seen from the side and cut open. An entry says how a
 * piece behaves; its drawing is in `@knowscroll/scroll-stage`, under the same name. A piece always fills the box the writer gives it.
 */
export interface PieceEntry {
  /** Width divided by height, for a piece that would look wrong in another shape: a wheel, a cell with its nucleus. It stands in the middle of its box. */
  readonly ratio?: number;
  /** The states it can be in. The first is the one it starts in. Every change between two states is animated by the drawing. */
  readonly states: readonly [string, ...string[]];
  /** Other pieces can be seen through it or inside it, so it may lie over them. */
  readonly open?: true;
  /** When its size changes it stays on its foot, like water in a tank. All others grow around their middle. */
  readonly standing?: true;
  /** It goes on at both ends, so the picture may cut it off there and show the rest larger. */
  readonly strip?: true;
  /** For the description: "a piston". */
  readonly words: string;
  /** What the writer model should know, when the name does not say it. */
  readonly note?: string;
}
export type Pieces = Readonly<Record<string, PieceEntry>>;
