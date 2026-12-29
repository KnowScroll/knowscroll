/**
 * What a person earned when Scrolls still had questions (D-063, D-188): the landmarks in their Universe, and the week's Orbit. No Scroll has a
 * question any more (D-536), so nothing is added; what was earned stays theirs to see, to export and to erase.
 *
 * Play is a wall, not a signal: it is shown back to the person and never reaches ranking, planning, evidence, formation or the
 * Universe's places. Only the apps' composition roots, tests and the erasure registry may import this module, and it imports only the
 * public surfaces of `identity` and `content`: two allow-lists (`play-wall-*` in `.dependency-cruiser.cjs`), so a module the lists never
 * named, and a path through one, is walled too. `pnpm boundaries:probe` proves they fail.
 */
import type { ReadLandmarks } from './application/read-landmarks.js';
import type { ReadOrbit } from './application/read-orbit.js';

export type { ReadLandmarksResult } from './application/read-landmarks.js';
export type { ReadOrbitResult } from './application/read-orbit.js';

export interface PlayUseCases {
  readonly readLandmarks: ReadLandmarks;
  readonly readOrbit: ReadOrbit;
}

export const PLAY_USE_CASES = Symbol('play.useCases');
