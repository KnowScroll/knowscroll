/**
 * How close two stars' subjects are (#871): a score from 0 (nothing in common) to 1 (one subject), set once per pair of systems in
 * the catalogue and the same for everyone. A person's stars are grouped by these scores, so they are authored here and reviewed in the
 * pull request that adds a system, never worked out from what readers do.
 *
 * This list is the authoring source of `content.system_closeness`, as the library plan is of the catalogue's nodes: the first release's
 * pairs are exactly these, and `content catalogue sync` stores a later system's pairs in the release that adds it. A pair, once stored,
 * never changes; a different score here for a stored pair is refused. `closeness.test.ts` fails until every pair of the plan's systems
 * has one score, which is what makes the change that adds a system add its scores.
 */
export interface SystemCloseness {
  /** The system whose id sorts first. */
  readonly a: string;
  /** The system whose id sorts second. */
  readonly b: string;
  /** 0 to 1, at most three decimals. */
  readonly score: number;
}

export const SYSTEM_CLOSENESS: readonly SystemCloseness[] = Object.freeze([
  { a: 'computing', b: 'earth', score: 0.1 },
  { a: 'computing', b: 'history', score: 0.15 },
  { a: 'computing', b: 'how-things-work', score: 0.2 },
  { a: 'computing', b: 'human-body', score: 0.1 },
  { a: 'computing', b: 'machine-learning', score: 0.9 },
  { a: 'computing', b: 'space', score: 0.25 },
  { a: 'earth', b: 'history', score: 0.2 },
  { a: 'earth', b: 'how-things-work', score: 0.55 },
  { a: 'earth', b: 'human-body', score: 0.45 },
  { a: 'earth', b: 'machine-learning', score: 0.1 },
  { a: 'earth', b: 'space', score: 0.6 },
  { a: 'history', b: 'how-things-work', score: 0.2 },
  { a: 'history', b: 'human-body', score: 0.2 },
  { a: 'history', b: 'machine-learning', score: 0.05 },
  { a: 'history', b: 'space', score: 0.2 },
  { a: 'how-things-work', b: 'human-body', score: 0.1 },
  { a: 'how-things-work', b: 'machine-learning', score: 0.1 },
  { a: 'how-things-work', b: 'space', score: 0.5 },
  { a: 'human-body', b: 'machine-learning', score: 0.25 },
  { a: 'human-body', b: 'space', score: 0.3 },
  { a: 'machine-learning', b: 'space', score: 0.15 },
]);

/** The key a pair is held by, the same whichever way round it is asked for. */
export const closenessKey = (x: string, y: string): string => (x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`);

/** Whether a score is one the table accepts: 0 to 1 with at most three decimals. */
export const isClosenessScore = (score: number): boolean =>
  Number.isFinite(score) && score >= 0 && score <= 1 && Math.abs(score * 1000 - Math.round(score * 1000)) < 1e-9;
