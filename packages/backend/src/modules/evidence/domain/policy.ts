/**
 * Parameters of Scroll evidence qualification as one versioned policy record (blueprint §8: "keep
 * equations in pure functions and parameters in versioned policy records"). The values are
 * **proposed v0 policy, bench values for testing**, not empirical claims: the blueprint calls them
 * placeholders, and very short or atypical interactive articles need separate calibration. A change
 * to any value is a new `version`, which the evidence revision records, so every stored result says
 * which policy produced it and a new policy can be applied to the same input as a new revision.
 */
export interface ScrollQualificationPolicy {
  readonly version: string;
  /** Weight of weighted block coverage in q (blueprint §8: 0.5). */
  readonly coverageWeight: number;
  /** Weight of active dwell against the reading estimate in q (blueprint §8: 0.5). */
  readonly dwellWeight: number;
  /** `q` a qualified reading needs (blueprint §8: 0.6). */
  readonly minQ: number;
  /** Weighted coverage a qualified Scroll reading needs (blueprint §8: 0.5). */
  readonly minCoverage: number;
  /**
   * Unique visible time while the article was active before a block counts as seen: passing a block
   * in a flick does not (blueprint §8: scrolling past a heading is not understanding).
   */
  readonly minBlockVisibleMs: number;
  /** The least peak visible fraction a block must have reached to count. */
  readonly minPeakFraction: number;
  /** The recorder build that reports enough to qualify a reading (lower builds leave it unknown). */
  readonly minInstrumentationVersion: number;
  /**
   * How visible time is counted. `per-unit`: every unit on screen earns the whole of each moment, so several units seen
   * together each earn it at once. `shared`: each moment is divided between the units on screen in proportion to their
   * weight, so a screen of four paragraphs earns each about a quarter (#761, Folio README 7.2).
   */
  readonly clock: 'per-unit' | 'shared';
}

export const SCROLL_QUALIFICATION_POLICY_V0: ScrollQualificationPolicy = Object.freeze({
  version: 'scroll-qualification.v0',
  coverageWeight: 0.5,
  dwellWeight: 0.5,
  minQ: 0.6,
  minCoverage: 0.5,
  minBlockVisibleMs: 500,
  minPeakFraction: 0.5,
  minInstrumentationVersion: 1,
  clock: 'per-unit',
});

/**
 * Bounds the intake applies to client claims (`observation-bounds.v1`): a client's time is never
 * authority (blueprint §6), so claims are bounded against the server's own clock and the
 * exposure's activation, not rejected wholesale.
 */
export interface ObservationBounds {
  readonly version: string;
  /** Slack on the elapsed wall time since activation a claimed offset may reach (clock and network jitter). */
  readonly elapsedToleranceMs: number;
  /** `occurredAt` further than this into the future is clamped to the receive time. */
  readonly maxFutureSkewMs: number;
  /** An event older than this at receipt is refused: a recorder buffer cannot be replayed forever. */
  readonly maxEventAgeMs: number;
}

export const OBSERVATION_BOUNDS_V1: ObservationBounds = Object.freeze({
  version: 'observation-bounds.v1',
  elapsedToleranceMs: 2_000,
  maxFutureSkewMs: 300_000,
  maxEventAgeMs: 7 * 24 * 60 * 60 * 1000,
});

/** Same thresholds, explicitly new session-domain summary semantics. */
export const SCROLL_RECORDING_QUALIFICATION_POLICY: ScrollQualificationPolicy = Object.freeze({
  ...SCROLL_QUALIFICATION_POLICY_V0,
  version: 'scroll-qualification.recording.v1',
});

/**
 * The shared clock (#761, decision E1): the same thresholds, and each moment of visible time is shared between the
 * units on screen in proportion to their words, so a unit's own minimum (40 % of its words' time) and the policy's
 * floor apply to its share. It qualifies readings of a document v3 (reading facts v4, whose units are beats) and no
 * other: v1 and v2 readings keep the policies they had, and the numbers they gave. Like v0 and `recording.v1`, there is
 * one label per clock domain, so a stored label still says which domain wrote the row.
 */
export const SCROLL_SHARED_QUALIFICATION_POLICY: ScrollQualificationPolicy = Object.freeze({
  ...SCROLL_QUALIFICATION_POLICY_V0,
  version: 'scroll-qualification.shared.v1',
  clock: 'shared',
});

/** The shared clock for a recorded session: the same rule as `scroll-qualification.shared.v1`, in the session domain. */
export const SCROLL_SHARED_RECORDING_QUALIFICATION_POLICY: ScrollQualificationPolicy = Object.freeze({
  ...SCROLL_SHARED_QUALIFICATION_POLICY,
  version: 'scroll-qualification.shared.recording.v1',
});

/** The reading-facts versions whose readings the shared clock qualifies: the beats of a document v3 and the paragraphs of a `scroll-document.v4`. */
const SHARED_CLOCK_FACTS_VERSIONS: readonly number[] = [4, 5];
export const readOnSharedClock = (readingFactsVersion: number): boolean =>
  SHARED_CLOCK_FACTS_VERSIONS.includes(readingFactsVersion);

/** Every Scroll qualification policy, so a stored label can be read back to its record. */
export const SCROLL_QUALIFICATION_POLICIES: readonly ScrollQualificationPolicy[] = [
  SCROLL_QUALIFICATION_POLICY_V0,
  SCROLL_RECORDING_QUALIFICATION_POLICY,
  SCROLL_SHARED_QUALIFICATION_POLICY,
  SCROLL_SHARED_RECORDING_QUALIFICATION_POLICY,
];
