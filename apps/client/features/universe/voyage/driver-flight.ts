/**
 * The flight under way and the stop the camera rests at after it: when a flight starts, where it has the camera this
 * frame, and how the camera eases into its stop's room at rest. The path itself is `flight.ts`.
 */
import type { Vec3 } from '../space/camera-rig';
import type { DriverPinch } from './driver-pinch';
import { flightAt, planFlight, type FlightFrame, type FlightPlan } from './flight';
import { STOPS, targetKey, type VoyageTarget } from './ladder';
import { chainOf, globeHold, peakOf, type ChainPlaces, type PlacedChain, type ViewSize } from './voyage-chains';
import type { VoyageControl } from './voyage-control';

/**
 * How fast the camera at rest follows a change of its stop's own distance (the room under a planet's globe changing
 * as chips come and go, or the screen turning), per second: it eases there, never jumps.
 */
const ROOM_EASE_RATE = 4;
/** A stop's distance that changed by more than this share during a flight is eased into after it lands. */
const ROOM_MOVED = 1e-6;
/** A pinch never takes the camera nearer a planet's centre than this many of its radii. */
const NEAREST_RADII = 1.15;
/**
 * Two fingers that come down mid-flight make the rest of the flight this many times faster, so the camera reaches its
 * stop and the fingers take it from there. The prototype cancels the flight where it is (`zoomTo`); here a stop is the
 * only place the camera can rest, so it hurries to one instead of standing still between two.
 */
const PINCH_HURRY = 4;
/** How fast the hurry comes and goes, per second: a flight speeds up over a few frames, never in one. */
const HURRY_RATE = 8;

/** A place as a flight remembers it: its stop, star and planet (a region's ground is its planet's). */
const placeKeyOf = (target: VoyageTarget): string =>
  `${target.stop}|${target.groupId ?? ''}|${target.systemId ?? ''}|${target.planetId ?? ''}|${target.stop === 'planet' ? (target.regionId ?? '') : ''}|${target.heart === true ? 'heart' : ''}`;

/** A flight under way: its plan, how far through it is (seconds of flight, which a pinch can hurry) and the target it leaves. */
export interface Flight {
  readonly plan: FlightPlan;
  /** Null until its first frame, which is its start. */
  elapsed: number | null;
  readonly from: VoyageTarget;
  /** A fall into the stop the camera is at, not a flight between two ({@link VoyageControl.fallIn}). */
  readonly fall?: boolean;
}

export function createDriverFlight(control: VoyageControl, pinch: DriverPinch) {
  /** {@link targetKey} of the screen's target as last seen: a different one starts a flight. */
  let currentKey = '';
  /** Where the camera is: the places it is in, what it looks at and how far away, as of the last frame. */
  let station: { ids: readonly string[]; focus: Vec3; distance: number } | null = null;
  /** The target the camera was last sent to: what the next flight leaves. */
  let arrived: VoyageTarget | null = null;
  let flight: Flight | null = null;
  /**
   * The places flown to in this session, by stop, star and planet (a region's ground counts as its planet's): a flight
   * back to one is quicker (the prototype's `seen`).
   */
  const flownTo = new Set<string>();
  /** The stop's distance the camera stands at, at rest, eased toward the target's ({@link ROOM_EASE_RATE}); null in a flight. */
  let restDistance: number | null = null;
  /** How far up the globe at its stop is raised from its `heldAt`, in layout points, eased (`globeHold`). */
  let lift = 0;
  /** This frame put the camera straight at its stop (a skip, a cut, the first frame): the lift goes there too. */
  let cutToStop = true;
  /** {@link VoyageControl.skips} as last seen: a larger count ends the flight under way. */
  let skipsSeen = 0;
  /** The {@link VoyageControl.fallIn} id last made (or passed over under reduced motion): each falls once. */
  let fallSeen: number | null = null;
  /** How much faster than planned the flight under way runs: 1, or toward {@link PINCH_HURRY} while fingers pinch. */
  let hurry = 1;

  /**
   * Starts a flight to a new target, or cuts to it on the first frame and under reduced motion. A flight a pinch asked
   * for is quicker: the fingers already moved the camera part of the way. Returns whether the target changed.
   */
  const retarget = (places: ChainPlaces, size: ViewSize, pinched: boolean): boolean => {
    const next = control.target;
    const key = targetKey(next);
    if (key === currentKey) return false;
    currentKey = key;
    const leaving = arrived;
    arrived = next;
    // A ladder that is read again before the person has gone anywhere (an account's groups arriving, so the whole universe
    // becomes its home supercluster) is a cut, not a journey: nothing was flown to yet.
    const rereadHome =
      leaving?.stop === 'universe' && (next.stop === 'supercluster' || next.stop === 'cluster') && flownTo.size === 0;
    if (station === null || leaving === null || control.reducedMotion || rereadHome) {
      flight = null;
      return true;
    }
    const from = chainOf(leaving, places, size);
    const to = chainOf(next, places, size);
    const place = placeKeyOf(next);
    const again = flownTo.has(place);
    flownTo.add(place);
    flight = {
      plan: planFlight({
        fromDistance: station.distance,
        toDistance: to.stopDistance,
        peakDistance: peakOf(from, to),
        launchFocus: station.focus,
        fromChain: from.chain,
        toChain: to.chain,
        touchesGround: next.stop === 'ground' || leaving.stop === 'ground',
        fast: pinched,
        again,
      }),
      elapsed: null,
      from: leaving,
    };
    return true;
  };

  /**
   * Starts the fall the screen asked for, if it is a new one: a flight to the stop the camera is at, from `fromScale`
   * times its distance. It may come on the first frame (the stage mounted under the film's last moments, or after it).
   */
  const fallIntoStop = (places: ChainPlaces, size: ViewSize) => {
    const fall = control.fallIn;
    if (fall === undefined || fall === null || fall.id === fallSeen) return;
    fallSeen = fall.id;
    if (control.reducedMotion) return;
    const stop = chainOf(control.target, places, size);
    flight = {
      plan: planFlight({
        fromDistance: stop.stopDistance * fall.fromScale,
        toDistance: stop.stopDistance,
        peakDistance: null,
        launchFocus: stop.chain[0]!.point,
        fromChain: stop.chain,
        toChain: stop.chain,
        touchesGround: false,
        again: fall.again,
      }),
      elapsed: null,
      from: control.target,
      fall: true,
    };
  };

  return {
    /** The flight under way; null at rest. */
    current: () => flight,
    /** {@link targetKey} of the target the camera is at or flying to. */
    key: () => currentKey,
    /** Starts, skips or cuts what the screen has asked for since the last frame. */
    begin(places: ChainPlaces, size: ViewSize) {
      // A tap during a flight skips to its end (the prototype's `skip`): the camera is where it was going.
      if (control.skips !== skipsSeen) {
        skipsSeen = control.skips;
        flight = null;
      }
      // A new flight leaves from where the camera stands and looks, a pinch's zoom included, and carries it from there.
      if (retarget(places, size, pinch.asked())) pinch.carried();
      fallIntoStop(places, size);
    },
    /**
     * The fall into a black hole let go of the camera and the target is as it was (Back, before the plunge): a flight from where the
     * fall left it to the stop it holds, as quick as a place flown to before, with no flight line.
     */
    backToStop(places: ChainPlaces, size: ViewSize) {
      if (station === null) return;
      const stop = chainOf(control.target, places, size);
      flight = {
        plan: planFlight({
          fromDistance: station.distance,
          toDistance: stop.stopDistance,
          peakDistance: null,
          launchFocus: station.focus,
          fromChain: stop.chain,
          toChain: stop.chain,
          touchesGround: false,
          again: true,
        }),
        elapsed: null,
        from: control.target,
        fall: true,
      };
    },
    /**
     * Where the camera is this frame: along the flight under way (`from` is the chain of the place it leaves, and `elapsed`
     * the time since the last frame), or at rest at the stop of `target`.
     */
    step(target: PlacedChain, from: PlacedChain | null, elapsed: number, dt: number): FlightFrame {
      if (flight !== null && from !== null) {
        hurry += ((control.zoom === null ? 1 : PINCH_HURRY) - hurry) * Math.min(1, dt * HURRY_RATE);
        flight.elapsed = flight.elapsed === null ? 0 : flight.elapsed + elapsed * hurry;
        const frame = flightAt(flight.plan, flight.elapsed, from.chain, target.chain);
        // A flight that lands rests where it landed: if the stop's own distance changed on the way (a short phone's chips
        // are measured once the view has changed), the rest eases the rest of the way, never in one frame.
        const moved = Math.abs(flight.plan.toDistance - target.stopDistance) > ROOM_MOVED * target.stopDistance;
        restDistance = frame.done && moved ? frame.distance : null;
        if (frame.done) flight = null;
        return frame;
      }
      hurry = 1;
      // A change of the stop's own distance while the camera rests there is eased; arriving by a skip or a cut, or on the
      // first frame, it stands at the stop at once, and so does the globe's lift below.
      cutToStop = control.reducedMotion || restDistance === null;
      restDistance =
        restDistance === null || cutToStop
          ? target.stopDistance
          : restDistance + (target.stopDistance - restDistance) * Math.min(1, dt * ROOM_EASE_RATE);
      return {
        // At rest the camera looks at the place itself: on the ground too, the planet's centre, from nearer.
        distance: Math.max(
          restDistance * pinch.zoom() * (control.dolly ?? 1),
          (target.planetRadius ?? 0) * NEAREST_RADII,
        ),
        focus: pinch.aimedFrom(target.chain[0]!.point),
        q: 1,
        done: true,
      };
    },
    /** The camera stands here this frame, whatever put it there: the next flight leaves from it. */
    standsAt(ids: readonly string[], focus: Vec3, distance: number) {
      station = { ids, focus, distance };
    },
    /**
     * How far up the camera holds the globe this frame, in layout points: on a short phone the globe at its stop may be raised as
     * well as held smaller (`globeHold`), eased as the distance is.
     */
    liftGlobe(size: ViewSize, inGalaxy: boolean, dt: number): number {
      const wantLift =
        control.target.stop === 'planet' && !inGalaxy
          ? STOPS.planet.heldAt * size.height - globeHold(size, control.globeRoom ?? null).centreY
          : 0;
      lift = cutToStop ? wantLift : lift + (wantLift - lift) * Math.min(1, dt * ROOM_EASE_RATE);
      cutToStop = false;
      return lift;
    },
  };
}
