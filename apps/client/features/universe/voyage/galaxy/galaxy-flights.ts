/**
 * Where the camera is now, and the plan of a flight from there to a place of a galaxy (#928). Pure and three-free. A
 * flight between two places neither of which holds the other climbs to the stop that holds both (`peakOf`); this is
 * the one place that wires a galaxy's chains and peak into the voyage's `planFlight`, for the gallery page's flights
 * and for the fall's.
 */
import type { Vec3 } from '../../space/camera-rig';
import { planFlight, type FlightPlan } from '../flight';
import { galaxyChain, peakOf, type GalaxyDistances, type GalaxyPlaces, type GalaxyTarget } from './galaxy-stops';

/** The camera at one moment: scene time, where it looks, how far it stands. */
export interface CameraNow {
  readonly t: number;
  readonly focus: Vec3;
  readonly distance: number;
}

/**
 * The plan of a flight from `from` to `to` that leaves `now`, from where the camera really is (it may be part way
 * through another flight). `again`: the place was flown to before, so the flight takes 0.55 of the time.
 */
export function planGalaxyFlight(
  from: GalaxyTarget,
  to: GalaxyTarget,
  now: CameraNow,
  places: GalaxyPlaces,
  distances: GalaxyDistances,
  again: boolean,
): FlightPlan {
  return planFlight({
    fromDistance: now.distance,
    toDistance: distances[to.stop],
    peakDistance: peakOf(from, to, distances),
    launchFocus: now.focus,
    fromChain: galaxyChain(from, places, distances),
    toChain: galaxyChain(to, places, distances),
    touchesGround: from.stop === 'ground' || to.stop === 'ground',
    again,
  });
}
