import type { CutroomV2Result } from './result.js';

/** What the connector knows of the request, to hold the result against it. */
export interface ResultExpectation {
  readonly jobId: string;
  readonly requestId: string;
  /** The Reel was asked for as research (D-465): there is no supplied fact sheet to compare. */
  readonly research: boolean;
  readonly suppliedFacts: readonly { readonly id: string; readonly text: string }[];
  /** A test cut (D-467): its `approved` is recorded and ignored, and an old cut that has no request id is accepted. */
  readonly fixture: boolean;
  /**
   * The world publishes a playable cut whatever the engine's verdict (`KS_REELS_PUBLISH_UNAPPROVED`, D-517, amending D-466). The
   * verdict is still recorded as it came; only the two findings about it are left out. Every other finding stays.
   */
  readonly publishUnapproved?: boolean | undefined;
}

/** The profile of the copied file as ffprobe measured it. */
export interface MeasuredMedia {
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

export const MAX_REEL_BYTES = 64 * 1024 * 1024;
export const MIN_REEL_SECONDS = 20;
export const MAX_REEL_SECONDS = 120;
const EDGE_S = 0.05;
const END_S = 0.1;
const DURATION_S = 0.25;
const FPS_TOLERANCE = 0.01;

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

/**
 * Checks a finished job's result against what was asked (design section 3, `reel-provenance.v2`). Pure: no file, no clock, no network.
 * Returns finding codes, none when the result may be imported. Any finding refuses for good: the result is cutroom-v2's own statement
 * and it will not change.
 */
export function checkResult(result: CutroomV2Result, expected: ResultExpectation): readonly string[] {
  const found = new Set<string>();
  if (result.id !== expected.jobId) found.add('result_job_mismatch');
  if (result.request_id !== expected.requestId && !(expected.fixture && result.request_id === null))
    found.add('result_request_mismatch');
  if (result.status !== 'done') found.add('result_not_done');
  if (!expected.fixture && expected.publishUnapproved !== true) {
    if (!result.approved) found.add('result_not_approved');
    if (result.blocking_fails.length > 0) found.add('result_blocking_fails');
  }
  if (result.title.length < 1 || result.title.length > 240) found.add('result_title');

  const known = new Map(result.facts.map((fact) => [fact.id, fact]));
  // A test cut was made before facts could be supplied (D-467): its sheet is its own, and the order only stands for it.
  if (!expected.research && !expected.fixture) {
    const supplied = new Map(expected.suppliedFacts.map((fact) => [fact.id, fact.text]));
    // cutroom-v2 returns the facts its story used, so the sheet may be a subset of what was sent (#930). Each non-derived fact must be a
    // sent one, word for word and with source `supplied`, once; a fact with any other source cannot come from a factual order.
    const returned = result.facts.filter((fact) => fact.source !== 'derived');
    if (
      returned.length === 0 ||
      returned.some((fact) => fact.source !== 'supplied' || supplied.get(fact.id) !== fact.text) ||
      new Set(returned.map((fact) => fact.id)).size !== returned.length
    )
      found.add('fact_sheet_mismatch');
  }
  if (result.shots.some((shot) => shot.facts.some((id) => !known.has(id)))) found.add('shot_fact_unknown');

  let previousEnd = 0;
  result.shots.forEach((shot, index) => {
    if (shot.n !== index + 1) found.add('shots_numbering');
    if (!near(shot.start_s, previousEnd, EDGE_S)) found.add(index === 0 ? 'shots_start' : 'shots_gap');
    if (!(shot.end_s > shot.start_s)) found.add('shots_empty_span');
    previousEnd = shot.end_s;
    if (shot.lines.length === 0 || shot.lines.some((line) => line.who.trim() === '' || line.text.trim() === ''))
      found.add('shot_without_lines');
    if (shot.lines.some((line) => line.start_s < shot.start_s - EDGE_S || line.end_s > shot.end_s + EDGE_S))
      found.add('line_outside_shot');
  });
  if (!near(previousEnd, result.film_s, END_S)) found.add('shots_end');
  return [...found];
}

/**
 * What can be refused before the file is copied: the size and the length the result itself reports. `media_size` and
 * `media_profile_refused` are the codes the copy and the probe give, so the answer is the same either way.
 */
export function checkClaimedMedia(result: CutroomV2Result): readonly string[] {
  const found: string[] = [];
  if (result.mp4.bytes > MAX_REEL_BYTES) found.push('media_size');
  const seconds = Math.max(result.mp4.duration_s, result.film_s);
  if (seconds < MIN_REEL_SECONDS || seconds > MAX_REEL_SECONDS) found.push('media_profile_refused');
  return found;
}

/** Holds the copied bytes against the result: the size and hash it claims. Checked before ffprobe reads the file. */
export function checkCopiedBytes(
  result: CutroomV2Result,
  copied: { readonly sha256: string; readonly size: number },
): readonly string[] {
  return copied.sha256 !== result.mp4.sha256 || copied.size !== result.mp4.bytes ? ['checksum_mismatch'] : [];
}

/** Holds the profile ffprobe measured against the result: the picture size, the frame rate and the length. */
export function checkProbedMedia(result: CutroomV2Result, probe: MeasuredMedia): readonly string[] {
  const found = new Set<string>();
  if (
    probe.width !== result.mp4.width ||
    probe.height !== result.mp4.height ||
    !near(probe.fps, result.mp4.fps, FPS_TOLERANCE)
  )
    found.add('media_profile_mismatch');
  const seconds = probe.durationMs / 1000;
  if (!near(seconds, result.mp4.duration_s, DURATION_S) || !near(seconds, result.film_s, DURATION_S))
    found.add('media_duration_mismatch');
  return [...found].sort();
}
