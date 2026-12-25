/**
 * The whole universe as the camera sees it from far out: the web drawn in place of the stars' bodies, and where the
 * universe stands on screen, which the friends' field follows.
 */
import * as THREE from 'three';
import type { Vec3 } from '../space/camera-rig';
import { smooth } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { DriverFrame } from './driver-frame';
import { UNIVERSE_TARGET } from './driver-places';
import { superclusterOfGroup } from './groups/group-view';
import type { Stop, VoyageTarget } from './ladder';
import { projectToScreen } from './screen-projection';
import { chainOf, webRadiusOf, type PlacedChain, type ViewSize } from './voyage-chains';
import type { UniverseOnScreen, VoyageControl } from './voyage-control';
import { drawBodies } from './web/web-bodies';
import { createWebLayer } from './web/web-layer';
import { webLookAt, type WebLook } from './web/web-look';

/** The web stop as a target: where the friends' field is measured from when the screen has a web stop. */
const WEB_TARGET: VoyageTarget = { stop: 'web', systemId: null, planetId: null, regionId: null };
/** The friends' field is fully in from this many times the universe stop's distance ... */
const FIELD_FULL_AT = 2.1;
/** ... and gone at this many (the prototype's `smooth(1.15, 2.1, d / d0)`). */
const FIELD_GONE_AT = 1.15;
/** The stops that look at the whole universe: the friends' field is drawn over any of them. */
const seesUniverse = (stop: Stop | null): boolean => stop === 'universe' || stop === 'web' || stop === 'outer';

/** What the last pose says of the whole universe, so the frame after it can say where it is on screen. */
interface UniverseSighting {
  readonly point: Vec3;
  /**
   * The distance the friends' field is measured from (the universe's own stop; with a web stop, that stop), the distance of
   * the universe's own stop, and the camera's distance now.
   */
  readonly restDistance: number;
  readonly universeRest: number;
  readonly distance: number;
  readonly focal: number;
  /** How far anything of the universe (the web, with a web stop) is drawn from `point`, in scene units. */
  readonly reach: number;
  /** What is drawn of the web and of the bodies; null where the screen has no web stop. */
  readonly look: WebLook | null;
}

/** The whole universe for one frame. */
interface UniverseSeen {
  readonly universe: PlacedChain;
  /** The web stop's distance; null where the screen has no web stop. */
  readonly webRest: number | null;
  /** What is drawn of the web and of the bodies; null where the screen has no web stop. */
  readonly look: WebLook | null;
}

export function createDriverUniverse(control: VoyageControl) {
  const webLayer = createWebLayer();
  /** The stars' bodies were drawn smaller than built in the last frame: the next frame that wants them whole puts them back. */
  let bodiesShrunk = false;
  /** Where the whole universe is, while the camera is at or going to the universe or past it, or leaving them; else null. */
  let sighting: UniverseSighting | null = null;
  const universeCentre = new THREE.Vector3();

  /** Where "You are here" glows, for an account with groups: the supercluster in view, not the middle of the frame. */
  const glowOffsetOf = (universe: PlacedChain): { glowOffset?: Vec3 } => {
    const groups = control.placeGroups;
    if (groups === null || groups === undefined) return {};
    const home = groups.placement.superclusters.get(superclusterOfGroup(groups.index, groups.inView).id);
    if (home === undefined) return {};
    const centre = universe.chain[0]!.point;
    return { glowOffset: [home.x - centre[0], 0, home.z - centre[2]] };
  };

  return {
    attach: (space: BuiltSpace) => webLayer.attach(space, control.web === true),
    /**
     * Places the whole universe for this frame's camera, or null where the frame does not need it; `leaving` is the place the
     * flight left, in the frame it lands in too.
     */
    see({ places, size, distance, focal }: DriverFrame, leaving: VoyageTarget | null): UniverseSeen | null {
      // With a web stop, how much of the web and of the stars' bodies is drawn follows the camera's distance (`web/web-look.ts`).
      const universe =
        control.web === true || seesUniverse(control.target.stop) || seesUniverse(leaving?.stop ?? null)
          ? chainOf(UNIVERSE_TARGET, places, size)
          : null;
      const webRest = control.web === true && universe !== null ? chainOf(WEB_TARGET, places, size).stopDistance : null;
      const look =
        universe === null || webRest === null
          ? null
          : webLookAt(distance / universe.stopDistance, webRest / universe.stopDistance);
      // The whole universe is placed on screen when the camera is at it or past it, or a flight leaves one of them, and
      // while any of the web is drawn.
      if (
        universe !== null &&
        (seesUniverse(control.target.stop) || seesUniverse(leaving?.stop ?? null) || (look !== null && look.web > 0))
      )
        sighting = {
          point: universe.chain[0]!.point,
          restDistance: webRest ?? universe.stopDistance,
          universeRest: universe.stopDistance,
          distance,
          focal,
          reach:
            look === null
              ? (control.wholeReach ?? Math.max(control.universeFocus.halfWidth, control.universeFocus.halfDepth))
              : webRadiusOf(places),
          look,
        };
      else sighting = null;
      return universe === null ? null : { universe, webRest, look };
    },
    /** With a web stop the bodies of your stars shrink away as the camera climbs to the web, which is drawn in their place. */
    drawBodies(space: BuiltSpace, bodies: number) {
      if (bodies < 1 || bodiesShrunk) {
        drawBodies(space, bodies);
        bodiesShrunk = bodies < 1;
      }
    },
    drawWeb({ space, places, t, distance, focal }: DriverFrame, seen: UniverseSeen | null) {
      if (seen !== null && seen.look !== null)
        webLayer.show({
          space,
          centre: seen.universe.chain[0]!.point,
          radius: webRadiusOf(places),
          ...glowOffsetOf(seen.universe),
          share: seen.look.web,
          radiusPx: (webRadiusOf(places) * focal) / Math.max(distance, 1e-6),
          cameraRadii: distance / webRadiusOf(places),
          time: t,
          reducedMotion: control.reducedMotion,
        });
      else webLayer.hide();
    },
    /** How far past the rim the camera is, 0 to 1, as the friends' field comes in. */
    pastRim: () =>
      sighting === null ? 0 : smooth(FIELD_GONE_AT, FIELD_FULL_AT, sighting.distance / sighting.universeRest),
    /** The universe's centre on screen as the camera was just posed (`space.camera` is up to date by `render`), with its size and fade. */
    onScreen(space: BuiltSpace, size: ViewSize): UniverseOnScreen | null {
      if (sighting === null) return null;
      const { point, restDistance, distance, focal, reach, look } = sighting;
      const centre = projectToScreen(universeCentre.set(...point), space.camera, size);
      return {
        x: centre.x,
        y: centre.y,
        radiusPx: (reach * focal) / Math.max(distance, 1e-6),
        fade: smooth(FIELD_GONE_AT, FIELD_FULL_AT, distance / restDistance),
        ...(look === null ? {} : { web: look.web, bodies: look.bodies }),
      };
    },
    compile: (renderer: THREE.WebGLRenderer, space: BuiltSpace) => webLayer.compile(renderer, space),
    dispose: () => webLayer.dispose(),
  };
}
