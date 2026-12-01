import { smooth } from '../../space/paint';

/**
 * How the web, and the bodies of your stars, come and go with the camera's distance. The web is whole at the web stop and
 * beyond it, thins as the camera passes in and is gone at the universe stop, so your first stars look as they always
 * did; your stars' bodies go the other way, shrinking away as the camera climbs to the web. Both are measured by the
 * camera's distance as a multiple of the universe stop's, so a pinch that spreads the camera out shows them live, and the
 * dive from the web to your stars (and a fall home through it) plays them backwards. Pure.
 */

/** The web has any of it from this many times the universe stop's distance, and is whole from {@link WEB_WHOLE_AT}. */
export const WEB_FROM = 1.15;
export const WEB_WHOLE_AT = 2.4;
/** The bodies begin to shrink from {@link BODIES_FULL_TO} and are gone at {@link BODIES_GONE_AT}. */
export const BODIES_FULL_TO = 1.2;
export const BODIES_GONE_AT = 1.9;
/**
 * A body drawn under this share has no name, no button and no pull on the ship: it is too small to be one. Over it a name
 * and a station's picture come in as the share rises to {@link BODIES_NAMED_FULL}, so they never stand full size beside a sun
 * that is shrinking away.
 */
export const BODIES_NAMED_FROM = 0.5;
export const BODIES_NAMED_FULL = 0.85;

export interface WebLook {
  /** How much of the web is drawn: 0 at the universe stop, 1 whole. */
  readonly web: number;
  /** How much of the stars' bodies is drawn: 1 at the universe stop, 0 gone. */
  readonly bodies: number;
}

/**
 * What is drawn with the camera `ratio` times as far as the universe stop, when the web stop stands `webRatio` times as far
 * (so the web is whole by the time the camera is there, however near the web stop is to the universe stop).
 */
export function webLookAt(ratio: number, webRatio: number): WebLook {
  const whole = Math.max(WEB_FROM + 0.3, Math.min(WEB_WHOLE_AT, 0.85 * webRatio));
  const gone = Math.max(BODIES_FULL_TO + 0.2, Math.min(BODIES_GONE_AT, 0.8 * webRatio));
  return { web: smooth(WEB_FROM, whole, ratio), bodies: 1 - smooth(BODIES_FULL_TO, gone, ratio) };
}

/** The warm halo round the web, as the flat bubble's rim (`OwnBubble`): its profile over the radius, a share of its edge. */
export const WEB_HALO_RADIUS = 1.1;
export const WEB_HALO_STOPS: readonly (readonly [number, number])[] = [
  [0, 0.07],
  [0.727, 0.07],
  [0.91, 0.3],
  [1, 0],
];
/** The glow where your stars are, "You are here": its radius as a share of the web's, and its profile. */
export const HERE_GLOW_RADIUS = 0.2;
export const HERE_GLOW_STOPS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.22, 0.6],
  [0.55, 0.17],
  [1, 0],
];
