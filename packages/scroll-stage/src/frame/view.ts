/** How one picture is shown. All lengths are stage units; the caller has put the ground at y 0 and one unit to its scale. */
export interface FrameView {
  /** How much of the picture lies above the ground. */
  readonly above: number;
  /** Seconds since the Scroll was opened, for the small motion that never stops. It stays at 0 for a reader who wants stills. */
  readonly time: number;
}
