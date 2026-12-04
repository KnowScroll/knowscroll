/**
 * A wheel's turn and a pinch's spread as stops of the ladder (Wave 4, part 2; the mock's `wheel`, `zoomTo` and `settle`).
 * A turn is measured as the log of the zoom it asks for. The first stop is one pinch step ({@link PINCH_STEP}, as a short
 * pinch and a key have always moved one), and each stop after it a further {@link STOP_SPAN}, as the ladder's stops stand
 * three to ten times apart in the mock: there a pinch of ×3.7 from your stars settles on a star, and one of ×10 on a planet.
 * A mouse notch is a stop, as a key is: notches add up one stop each. A trackpad's smooth scroll adds up as a turn, so
 * the camera follows it, and a long scroll, like a long pinch, crosses several stops. Pure: the controller adds the turn
 * up and moves one stop at a time.
 */
import { PINCH_STEP } from './pinch-gesture';

/** Each stop after the first asks for this much more zoom (the mock's stops stand three to ten times apart). */
export const STOP_SPAN = 4;
/** The turn, as a log of zoom, that moves the first stop and each one after it. */
export const FIRST_STOP = Math.log(PINCH_STEP);
export const NEXT_STOP = Math.log(STOP_SPAN);

/**
 * A wheel event this large (pixels), or one in lines or pages (Firefox's notch is 3 lines), is a mouse notch: one stop.
 * A trackpad's scroll comes as many small deltas; a notch is 100 in Chromium and 120 in some browsers.
 */
export const NOTCH_PIXELS = 50;
/** Pixels of a trackpad's scroll that make one first step (as much as a notch would turn). */
export const WHEEL_STEP_PIXELS = 100;
/**
 * A trackpad's pinch reaches the page as a wheel with `ctrlKey` and much smaller deltas: this many pixels make a first
 * step (the mock's ratio, 0.012 to 0.0022, of the plain wheel's). It is never a notch.
 */
export const PINCH_WHEEL_STEP_PIXELS = (WHEEL_STEP_PIXELS * 0.0022) / 0.012;
/** Rounding a turn to whole stops forgives this much, so a turn of exactly one step counts as one. */
const EXACT = 1e-9;

/** Whether a wheel event is a mouse notch (one stop) rather than part of a trackpad's smooth scroll or pinch. */
export const isNotch = (deltaY: number, deltaMode: number, ctrlKey: boolean): boolean =>
  !ctrlKey && (deltaMode !== 0 || Math.abs(deltaY) >= NOTCH_PIXELS);

/** A trackpad's wheel event as a turn, the log of the zoom it asks for: more than 0 is out (the wheel turned toward you). */
export const wheelTurn = (deltaY: number, ctrlKey: boolean): number =>
  (deltaY / (ctrlKey ? PINCH_WHEEL_STEP_PIXELS : WHEEL_STEP_PIXELS)) * FIRST_STOP;

/** The turn (a log of zoom, either way) that the next stop asks for, once `moved` stops of this turn have been moved. */
export const turnForStop = (moved: number): number => (moved === 0 ? FIRST_STOP : NEXT_STOP);

/** How many stops a turn of `turn` (a log of zoom, either way) moves: none short of a step, then one per span. */
export function stopsOfTurn(turn: number): number {
  const size = Math.abs(turn);
  if (!(size >= FIRST_STOP - EXACT)) return 0;
  return 1 + Math.floor((size - FIRST_STOP) / NEXT_STOP + EXACT);
}

/** How many stops a pinch moves for how far its fingers spread (more than 1) or closed: see {@link stopsOfTurn}. */
export const pinchStops = (ratio: number): number => (ratio > 0 ? stopsOfTurn(Math.log(ratio)) : 0);
