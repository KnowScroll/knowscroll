import type { MoreArt } from '../things/more.js';

/** How one picture is shown. All lengths are stage units; the caller has put the ground at y 0 and one unit to its scale. */
export interface FrameView {
  /** How much of the picture lies above the ground. */
  readonly above: number;
  /** How high above the ground the words of a cover end that stand over the picture. Null when none do. */
  readonly titleEnds: number | null;
  /** Seconds since the Scroll was opened, for the small motion that never stops. It stays at 0 for a reader who wants stills. */
  readonly time: number;
  /** The drawings of the objects and machines; null while they are not loaded. A picture that shows one is not drawn without them. */
  readonly more: MoreArt | null;
}
