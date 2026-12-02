/**
 * The numbers and curves of the new look's screen effects, none of it drawn here: the edges of the sky closing in with
 * speed, the dark veil over a cut, the pale veil of landing and lifting off, the shades behind the chrome, a friend's
 * tint, and the fade of a name by the size of what it names. They are the prototype's (`Universe.dc.html`), worked
 * out once so that the views (`screen-effects.tsx`) only draw them and a test can pin each.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { Stop } from './ladder';

/** A smooth step from 0 at `from` to 1 at `to` (the prototype's `sstep`). */
export function smoothStep(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

/** The dark of the sky (`SKY_CLEAR`), which every veil and shade over it is made of. */
export const SKY_DARK_HEX = '#020308';

/**
 * The edges of the sky close in with speed. A radial gradient over the whole stage, ship included: clear out to
 * `inner` of the shorter side, then darkening to `alpha` at `outer` of the diagonal. Its opacity is the thrust.
 */
export const VIGNETTE = { inner: 0.34, outer: 0.62, alpha: 0.62 } as const;

export interface VignetteGeometry {
  readonly centreX: number;
  readonly centreY: number;
  /** Where the gradient is still clear, in points from the centre. */
  readonly innerRadius: number;
  /** Where it is darkest. */
  readonly outerRadius: number;
  /** The clear part as a share of the outer radius: the offset of the gradient's first stop. */
  readonly clearShare: number;
}

/** Where the vignette is centred: the prototype's middle, a little above the middle of a phone (`AX`, `AY`). */
export const middleOf = (
  size: { readonly width: number; readonly height: number },
  desktop: boolean,
): { readonly x: number; readonly y: number } => ({
  x: size.width / 2 + (desktop ? 36 : 0),
  y: size.height * (desktop ? 0.5 : 0.45),
});

export function vignetteOf(
  size: { readonly width: number; readonly height: number },
  desktop: boolean,
): VignetteGeometry {
  const middle = middleOf(size, desktop);
  const innerRadius = Math.min(size.width, size.height) * VIGNETTE.inner;
  const outerRadius = Math.hypot(size.width, size.height) * VIGNETTE.outer;
  return {
    centreX: middle.x,
    centreY: middle.y,
    innerRadius,
    outerRadius,
    clearShare: Math.min(1, innerRadius / outerRadius),
  };
}

/**
 * A cut where a flight would have been is softened by a dark veil that lifts: `strength` at once, then `base` to the
 * power of the seconds (the prototype's `veil *= 0.004^dt`, gone in about 0.8 s).
 */
export const CUT_VEIL = { skip: 0.7, reducedMotion: 1, base: 0.004, seconds: 0.8 } as const;

/** The strength of the veil over a cut, by what made it. */
export const cutStrength = (kind: 'skip' | 'cut'): number => (kind === 'skip' ? CUT_VEIL.skip : CUT_VEIL.reducedMotion);

/** The crossing's arrival white decays as `0.03^t`: half in 0.2 s, about 1.3 s to nothing. */
export const ARRIVAL_FLASH = { base: 0.03, seconds: 1.3 } as const;

/** What is left of 1 after `seconds`, decaying as `base` to the power of the time. */
export const decayed = (base: number, seconds: number): number => Math.pow(base, seconds);

/**
 * An easing for an `Animated.timing` that runs from a value to 0 over `seconds`, so that the value follows
 * `base ** t` (an exponential decay) and still ends on 0 exactly. `progress` is 0 to 1; the result is the share of the
 * way from the start to 0 that has been covered.
 */
export function decayEasing(base: number, seconds: number): (progress: number) => number {
  const left = decayed(base, seconds);
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return (1 - Math.pow(left, progress)) / (1 - left);
  };
}

/** The pale veil of landing on the ground and lifting off it: `entry` (0 to 0.55) at half of this over the whole screen. */
export const PALE_VEIL = { colour: '#F6EEF2', share: 0.5 } as const;

/** The pale veil's opacity for the controller's `entry`. */
export const paleOpacity = (entry: number): number => PALE_VEIL.share * Math.min(0.55, Math.max(0, entry));

/** The shades behind the chrome: a top one and a bottom one, drawn only from the star's stop out. */
export const SHADES = {
  top: { height: 170, alpha: 0.6 },
  bottom: { height: 240, alpha: 0.66 },
  /** How long a shade takes to come in or go out with the stop. */
  easeMs: 450,
} as const;

/** The stops that have shades: the star and everything outside it. */
const SHADED: ReadonlySet<Stop> = new Set<Stop>(['star', 'cluster', 'supercluster', 'universe', 'web', 'outer']);

/** Whether this stop has the shades. */
export const shadedAt = (stop: Stop): boolean => SHADED.has(stop);

/** A friend's sky is tinted teal: `centre` of it in the middle, `edge` of it at `reach` of the diagonal. */
export const FRIEND_TINT = { colour: '#0B3A44', centre: 0.55, edge: 0.12, reach: 0.7 } as const;

/** The tint's gradient: its radius, from the middle of the stage. */
export const tintRadius = (size: { readonly width: number; readonly height: number }): number =>
  Math.hypot(size.width, size.height) * FRIEND_TINT.reach;

/** A name fainter than this is not drawn (its button stays): the prototype's cut-off. */
export const NAME_LEAST = 0.03;

/** Where a stop names its stars however small (`StopSpec.smallStarsNamed`), a star's name comes in from this many points across to this. */
export const SMALL_STAR_NAME_FROM = 2;
export const SMALL_STAR_NAME_FULL = 4;

/**
 * How much of its light a place's name has, from the size of what it names on screen (the prototype's windows, which
 * are in diameters). A planet's name comes in from 9 to 13 points across. A star's comes in from 8 to 13 (from 2 to 4 at
 * a stop that names its stars however small, `smallStars`) and goes out again from 58 to 80, when the camera is on it
 * and the star names its planets instead. Anything else, 1: a region's name is not sized by a body (the globe does not
 * say how far round it is).
 */
export function nameOpacity(kind: SpaceAnchor['kind'], radiusPx: number, smallStars = false): number {
  const across = radiusPx * 2;
  if (kind === 'planet') return smoothStep(9, 13, across);
  if (kind === 'system')
    return (
      (smallStars ? smoothStep(SMALL_STAR_NAME_FROM, SMALL_STAR_NAME_FULL, across) : smoothStep(8, 13, across)) *
      (1 - smoothStep(58, 80, across))
    );
  return 1;
}
