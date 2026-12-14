/**
 * The ship's depth (#1014): how far up or down the screen a flown ship is from where it parks, read as how far it has gone
 * into the sky or come back toward you. The drawing is flat, so depth is told three ways, all small and all a function of
 * where the ship is and how fast it goes, never of time:
 *
 * - the ship itself: smaller and dimmer as it goes up (far), a little larger toward you, and its length foreshortened while
 *   it moves away (`depthLook`);
 * - the camera: it moves a few percent along its view with the ship's depth, so near bodies grow and slide faster than far
 *   ones, which the sideways lean already does in the other two axes (`dollyOf`);
 * - the stars, which already streak with the camera's own movement (`star-boxes.ts`), so the dolly's movement streaks too.
 *
 * Nothing here moves a body or bends one. Pure, three-free and allocation-free: the controller calls it every frame, and with
 * reduced motion it is never asked (a ship that snaps has no depth to move through).
 */

/**
 * How the ship is drawn at a depth. One object is kept and refilled each frame ({@link depthLook}), so a frame makes none; read
 * it before the next frame.
 */
export interface DepthLook {
  /** A multiple of the ship's size. */
  scale: number;
  /** A multiple of the ship's colours: 1 is the art's own. */
  light: number;
  /** A multiple of the ship's length along its nose: under 1 while it moves away, a little over while it comes near. */
  squash: number;
}

/** A look with no depth: the ship as the art has it. */
export const flatLook = (): DepthLook => ({ scale: 1, light: 1, squash: 1 });

/**
 * Where the ship parks and how far it may go each way, in points: depth 0 is the parking spot, and 1 and -1 the room's top
 * and bottom edges. The ship parks low, so the two distances differ; each is measured on its own, so a ship at the top and
 * one at the bottom both reach the full look.
 */
export interface DepthRoom {
  readonly homeY: number;
  /** The distance from the parking spot up to the room's top, and down to its bottom. */
  readonly up: number;
  readonly down: number;
}

/** A ship at the top of its room is this much smaller than parked, and one at the bottom this much larger. */
export const FAR_SCALE = 0.8;
export const NEAR_SCALE = 1.15;
/** A ship at the top of its room is this much dimmer than parked; nearer than parked it is as lit as the art (the art is not brightened). */
export const FAR_LIGHT = 0.72;
/** The speed up the screen, in points a second, at which the ship's length is foreshortened most, and how much of it is then lost. */
export const RECEDE_FULL_SPEED = 260;
export const RECEDE_SQUASH = 0.18;
/** Coming toward you at full speed the length is stretched this much. */
export const APPROACH_STRETCH = 0.06;
/** The camera's move along its view at the room's top and bottom, as a share of its distance: up goes forward, down comes back. */
export const DOLLY_SHARE = 0.05;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
/** Smooth 0 to 1 over [0, 1], flat at both ends (no kink where a depth begins). */
const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * The ship's depth at `y`: 0 at the parking spot, up to 1 at the room's top (far), down to -1 at its bottom (near), each way
 * over its own distance. A side of the room with no height gives 0.
 */
export function depthOf(y: number, room: DepthRoom): number {
  if (y <= room.homeY) return room.up > 0 ? clamp((room.homeY - y) / room.up, 0, 1) : 0;
  return room.down > 0 ? -clamp((y - room.homeY) / room.down, 0, 1) : 0;
}

/** Fills `into` with the size, light and length of a ship at `depth` (see {@link depthOf}) going `vy` points a second down the screen. */
export function depthLook(depth: number, vy: number, into: DepthLook): DepthLook {
  const far = smooth(Math.max(0, depth));
  const near = smooth(Math.max(0, -depth));
  const away = clamp(-vy / RECEDE_FULL_SPEED, 0, 1);
  const toward = clamp(vy / RECEDE_FULL_SPEED, 0, 1);
  into.scale = 1 + (FAR_SCALE - 1) * far + (NEAR_SCALE - 1) * near;
  into.light = 1 + (FAR_LIGHT - 1) * far;
  into.squash = 1 - RECEDE_SQUASH * away + APPROACH_STRETCH * toward;
  return into;
}

/**
 * The camera's distance factor for a ship at `depth`: a ship gone into the sky (depth 1) moves the camera forward by
 * {@link DOLLY_SHARE}, one brought toward you (depth -1) back by as much; 1 at the parking spot.
 */
export const dollyOf = (depth: number): number => 1 - DOLLY_SHARE * depth;

/** How fast the camera follows the depth, per second: the ship's own lean rate (`ship-motion.ts`), so the two move as one. */
export const DOLLY_RATE = 3.2;

/**
 * The factor after `dt` seconds of following the depth: `current` eased toward {@link dollyOf} of it. A number that is not
 * finite (a depth from a room with no size, a frame with no time) never gets into the camera: it is read as no depth, no
 * time, and a dolly that was already not a number is 1.
 */
export function easeDolly(current: number, depth: number, dt: number): number {
  const from = Number.isFinite(current) ? current : 1;
  const target = Number.isFinite(depth) ? dollyOf(depth) : 1;
  const share = Number.isFinite(dt) ? Math.min(1, Math.max(0, dt) * DOLLY_RATE) : 0;
  return from + (target - from) * share;
}
