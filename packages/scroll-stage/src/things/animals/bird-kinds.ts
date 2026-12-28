import type { Spot } from '../../pen/marks.js';
import { WARM } from '../../pen/tones.js';
import type { Look } from '../look.js';

/** What tells the three birds apart. */
export interface Kind {
  readonly body: (look: Look) => string;
  readonly head: (look: Look) => string;
  readonly beak: readonly Spot[];
  /** The wing in full stretch: leading edge from shoulder to tip, then the trailing edge home. */
  readonly wing: readonly Spot[];
  readonly tail: readonly Spot[];
}

/** Long, narrow, bent at the wrist, with a dark tip. */
export const GULL: Kind = {
  body: ({ tones }) => tones.paper,
  head: ({ tones }) => tones.paper,
  beak: [
    [3.4, -1.2],
    [8.8, 0],
    [9, 1.8],
    [7.6, 1.2],
    [3.4, 1.4],
  ],
  wing: [
    [0, 0],
    [-1, -8],
    [-7, -14],
    [-16, -19],
    [-12, -11],
    [-10, -5],
    [-8, 0],
  ],
  tail: [
    [-9, -1.4],
    [-17, -1.6],
    [-16, 2],
    [-9, 2],
  ],
};
/** Broad, with its end split into fingers, and a fan of a tail. */
export const CROW: Kind = {
  body: ({ tones }) => tones.ink,
  head: ({ tones }) => tones.ink,
  beak: [
    [3, -2.4],
    [8, -0.8],
    [10, 1.4],
    [7, 1.2],
    [3, 1.8],
  ],
  wing: [
    [2, 0],
    [1, -9],
    [-3, -17],
    [-6, -13],
    [-9, -16.4],
    [-10, -11],
    [-13.6, -13],
    [-11, -6],
    [-10, 1],
  ],
  tail: [
    [-9, -1.6],
    [-18, -4],
    [-19.4, 0],
    [-17.4, 4],
    [-9, 2.6],
  ],
};
/** Short and pointed, on a plump grey body with two bars. */
export const PIGEON: Kind = {
  body: () => WARM[3],
  head: () => WARM[3],
  beak: [
    [3.4, -0.8],
    [6.4, 0.6],
    [3.2, 1.4],
  ],
  wing: [
    [1, 0],
    [0, -8],
    [-6, -13],
    [-14, -15],
    [-12, -8],
    [-9, 0],
  ],
  tail: [
    [-9, -1.2],
    [-17, -0.6],
    [-16.4, 3.4],
    [-9, 2.4],
  ],
};

export const KINDS: Readonly<Record<string, Kind>> = { gull: GULL, crow: CROW, pigeon: PIGEON };
