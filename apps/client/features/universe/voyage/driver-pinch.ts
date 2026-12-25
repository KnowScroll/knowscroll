/**
 * How a pinch moves the camera at rest: the zoom it holds and the place it turns toward, both eased back when the
 * fingers let go.
 */
import type { Vec3 } from '../space/camera-rig';
import { smooth } from '../space/paint';
import { chainOf, type ChainPlaces, type ViewSize } from './voyage-chains';
import type { VoyageControl } from './voyage-control';

/** How fast the camera eases back to its stop after a pinch lets go of it without moving a stop (per second). */
const ZOOM_RELAX_RATE = 6;
/** Pinched in to this share of its stop's distance, the camera aims wholly at the place under the fingers (1 / 1.4, the step). */
const AIMED_AT_ZOOM = 0.714;
/** An aim turned less than this toward a pinch's place is back on its stop. */
const AIM_FORGOTTEN = 1e-3;
/**
 * How fast the camera goes to where the fingers have taken the zoom, per second, when a flight they hurried lands: they
 * may have spread or closed while it flew, and the camera must not jump there in one frame.
 */
const CATCH_UP_RATE = 10;
/** The camera has caught up with the fingers once its zoom is within this share of theirs. */
const CAUGHT_UP = 0.01;

export type DriverPinch = ReturnType<typeof createDriverPinch>;

export function createDriverPinch(control: VoyageControl) {
  /** The pinch's zoom as drawn: the screen's while a pinch holds the camera, easing back to 1 when it lets go. */
  let zoom = 1;
  /** How far the camera's aim has turned toward the place a pinch in would go to (0 to 1), easing back with the zoom. */
  let aim = 0;
  /** Where the camera turns its aim while pinched in: the place's own point, as its stop would look at it. */
  let aimPoint: Vec3 | null = null;
  /**
   * A pinch held the camera in the last frame. The screen lets go of the pinch in the same moment it changes place,
   * so the flight that starts then is known to be a pinch's by this.
   */
  let pinchedLastFrame = false;
  /** A flight landed under fingers that pinch: the zoom eases to theirs, at {@link CATCH_UP_RATE}, instead of jumping. */
  let catchingUp = false;

  /** The point a pinch in turns the camera toward: a star's (from the whole universe) or a planet's (from its star). */
  const aimOf = (placeId: string | null, places: ChainPlaces, size: ViewSize): Vec3 | null => {
    if (placeId === null) return null;
    if (places.systemFocus(placeId) !== undefined)
      return chainOf({ stop: 'star', systemId: placeId, planetId: null, regionId: null }, places, size).chain[0]!.point;
    // A pinch in at a supercluster goes to the cluster under the fingers.
    if (places.groups?.spot(placeId) !== undefined)
      return chainOf(
        { stop: 'cluster', groupId: placeId, systemId: null, planetId: null, regionId: null },
        places,
        size,
      ).chain[0]!.point;
    return places.planetAt(placeId)?.position ?? null;
  };

  return {
    /** What the stop's distance is multiplied by this frame. */
    zoom: () => zoom,
    /** A flight that starts now is a pinch's: one holds the camera, or did in the last frame. */
    asked: () => pinchedLastFrame || control.zoom !== null,
    /** A new flight has taken the zoom with it: the camera leaves from where the zoom had put it. */
    carried() {
      zoom = 1;
    },
    /** Moves the zoom and the aim one frame on. */
    follow(places: ChainPlaces, size: ViewSize, dt: number, flying: boolean) {
      pinchedLastFrame = control.zoom !== null;
      const towardPoint = control.zoom === null ? null : aimOf(control.zoom.toward, places, size);
      if (flying || control.reducedMotion) {
        zoom = 1;
        aim = 0;
        catchingUp = flying && control.zoom !== null;
      } else if (control.zoom !== null && catchingUp) {
        zoom += (control.zoom.scale - zoom) * Math.min(1, dt * CATCH_UP_RATE);
        catchingUp = Math.abs(zoom / control.zoom.scale - 1) > CAUGHT_UP;
      } else if (control.zoom !== null) zoom = control.zoom.scale;
      else {
        catchingUp = false;
        zoom = 1 + (zoom - 1) * Math.exp(-dt * ZOOM_RELAX_RATE);
      }
      if (!flying && !control.reducedMotion && towardPoint !== null) {
        aimPoint = towardPoint;
        aim = smooth(1, AIMED_AT_ZOOM, zoom);
      } else aim *= Math.exp(-dt * ZOOM_RELAX_RATE);
      // Once the aim is back on its stop, the point it turned toward is forgotten, so the next pinch starts afresh.
      if (aim < AIM_FORGOTTEN) {
        aim = 0;
        aimPoint = null;
      }
    },
    /** What a camera at rest at `here` looks at: `here` itself, or turned toward the pinch's place. */
    aimedFrom: (here: Vec3): Vec3 =>
      aim > 0 && aimPoint !== null
        ? [
            here[0] + (aimPoint[0] - here[0]) * aim,
            here[1] + (aimPoint[1] - here[1]) * aim,
            here[2] + (aimPoint[2] - here[2]) * aim,
          ]
        : here,
    /** Something else holds the camera (a galaxy's moment, a fall into a black hole): it stands where that says. */
    letGo() {
      zoom = 1;
      aim = 0;
    },
  };
}
