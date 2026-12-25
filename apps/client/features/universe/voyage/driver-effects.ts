/**
 * What the screen draws over a flight: how much the edges of the sky close in with the camera's speed, and the pale veil
 * of landing on a planet's ground or lifting off it.
 */
import type { VoyageTarget } from './ladder';
import type { VoyageControl } from './voyage-control';

/**
 * The edges of the sky close in with the speed of the camera's fall or climb (the prototype's `thrust`): full at a
 * change of the log of its distance of 2 a second, eased at 5 a second, and dropped once this faint at rest.
 */
const THRUST_GAIN = 0.5;
const THRUST_RATE = 5;
const THRUST_GONE = 0.01;
/** The pale veil of landing and lifting off at its peak, halfway (the prototype's `0.55 · sin(πq)`). */
const ENTRY_PEAK = 0.55;

export function createDriverEffects(control: VoyageControl) {
  /** The camera's distance in the last frame, for how fast it changes ({@link thrust}). */
  let lastDistance: number | null = null;
  /** How fast the camera's distance changes, eased (the prototype's `thrust`); 0 at rest. */
  let thrust = 0;
  /** The pale veil of a flight down to a planet's ground or up from it, as of the last frame. */
  let entry = 0;
  return {
    thrust: () => thrust,
    entry: () => entry,
    /** A step in one go (the first frame of a moment, a skip) is a cut: it must not read as speed. */
    cut() {
      lastDistance = null;
    },
    /**
     * The edges of the sky close in as the camera's distance changes fast: only while it is `moving` (in a flight, or the moment's),
     * never under reduced motion.
     */
    rush(distance: number, dt: number, moving: boolean) {
      const rate = lastDistance === null || dt === 0 ? 0 : Math.abs(Math.log(distance / lastDistance)) / dt;
      lastDistance = distance;
      const wanted = moving && !control.reducedMotion ? Math.min(1, rate * THRUST_GAIN) : 0;
      thrust += (wanted - thrust) * Math.min(1, dt * THRUST_RATE);
      if (thrust < THRUST_GONE && wanted === 0) thrust = 0;
    },
    /**
     * The pale veil peaks halfway down to the ground, or up from it to the same planet's globe (the prototype's land and
     * launch); a hop between regions, or a climb from the ground straight to a star, has none. `q` is the time through the flight.
     */
    veil(leaving: VoyageTarget | null, q: number, flying: boolean) {
      const landing = leaving !== null && leaving.stop !== 'ground' && control.target.stop === 'ground';
      const launching =
        leaving?.stop === 'ground' && control.target.stop === 'planet' && leaving.planetId === control.target.planetId;
      entry = flying && (landing || launching) ? ENTRY_PEAK * Math.sin(Math.PI * Math.min(1, Math.max(0, q))) : 0;
    },
  };
}
