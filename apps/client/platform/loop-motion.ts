/** How one turn of a loop passes: it `slows` towards its end, or it `sways`, slow at both ends. */
export type LoopPace = 'slows' | 'sways';

/** What a loop shows at one point of its turn. `at` runs from 0 to 1 in the loop's own pace; between two points it goes straight. */
export interface LoopFrame {
  readonly at: number;
  readonly opacity?: number;
  readonly translateX?: number;
  readonly translateY?: number;
  readonly scale?: number;
}

/** A movement that starts over for ever. Opacity and transforms only, never layout. */
export interface LoopMotion {
  /** How long one turn takes, in milliseconds. */
  readonly duration: number;
  readonly pace: LoopPace;
  readonly frames: readonly LoopFrame[];
}
