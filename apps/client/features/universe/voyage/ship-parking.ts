/**
 * Where the ship parks when nothing holds it, and the part of the screen it may go in. On the ground `ground-home.ts` says
 * where it stands. Pure and three-free: a number that copies the design prototype (`Universe.dc.html`, Round 7.3) names
 * the prototype's own constant.
 */
import type { SpaceAnchor } from '../space/space-surface';
import type { Disc } from './outer/friend-field';
import { parkingSpot, type ShipBounds, type ShipHome } from './ship-motion';
import type { VoyageFrame } from './voyage-control';
import type { Size, VoyageInputs } from './voyage-inputs';

/**
 * Where the ship parks, where the view leans from and how far it may go, for each layout (the prototype's `DESK`
 * branches in its ship code). A phone keeps it clear of the header above and the chips below; a desktop has neither.
 */
export const SHIP_LAYOUT = {
  phone: { parkAt: 0.675, leanCentre: 0.56, margins: { side: 26, top: 150, bottom: 204 } },
  desktop: { parkAt: 0.8, leanCentre: 0.6, margins: { side: 26, top: 70, bottom: 60 } },
} as const;

/** The ship's layout: the desktop's when the screen is on the product's desktop layout. */
export const shipLayoutOf = (desktop: boolean) => (desktop ? SHIP_LAYOUT.desktop : SHIP_LAYOUT.phone);

/** The room the ship may go in on a stage of `size`: the layout's margins, the top never taking more than a quarter of its height and the bottom 30 per cent. */
export const shipBoundsOf = (size: Size, desktop: boolean): ShipBounds => {
  const { margins } = shipLayoutOf(desktop);
  return {
    left: margins.side,
    right: size.width - margins.side,
    top: Math.min(margins.top, size.height * 0.25),
    bottom: size.height - Math.min(margins.bottom, size.height * 0.3),
  };
};

/** The ship goes round a globe whose radius on screen is over this (pixels): the same as the driver's `NAMED_FROM_PX`. */
const ORBIT_FROM_PX = 90;
/** The ship's size parked low in the sky, in points (the prototype's `hs = 32`). */
export const PARKED_SIZE = 32;
/** The ship's size going round a globe, in points (the prototype's 26 for a planet in orbit). */
const ORBIT_SIZE = 26;
/** The ship's size standing on a region, in points. */
const REGION_SIZE = 30;
/**
 * Where the ship berths at a star, in radii of its sun on screen: up and to the right of it, about where the prototype's
 * `berth` (+30, −24 beside a sun some 40 pt across on a phone) puts it, tilted the same way. Its size follows the sun's,
 * within the prototype's 15 to 44 points.
 */
const BERTH = { right: 1.55, up: 1.2, size: 0.75, smallest: 15, largest: 44, heading: 0.56 } as const;
/** The corners round the sun the berth tries, in order: (right, up) as signs; mirrored to the left, the ship tilts left. */
const BERTH_CORNERS: readonly (readonly [number, number])[] = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
/** How far above a region's name point the ship stands, in points. */
const REGION_RISE = 22;
/** ... and under this: nearer than that the globe fills the view, and the ship parks instead. */
const ORBIT_TO_PX = 400;
/** The ship's orbit round a globe turns this fast, in radians per second (the prototype's `a = T * 0.5`). */
const ORBIT_RATE = 0.5;
/** The orbit's half width, as a share of the globe's radius (the prototype's `1.34`). */
const ORBIT_WIDTH = 1.34;
/** The orbit's half height, as a share of the globe's radius (the prototype's `0.34`). */
const ORBIT_HEIGHT = 0.34;
/** How far up the orbit's middle rides, as a share of the globe's radius (the prototype's `R * 0.1`). */
const ORBIT_RISE = 0.1;
/** A parked ship steps clear of a named place by at least this much, in points. */
const PARK_CLEARANCE = 24;
/** A parked ship hovers up and down by this much (points), at {@link BOB_RATE} (the prototype's `sin(1.3 T) * 2.5`). */
const BOB_HEIGHT = 2.5;
/** How fast a parked ship hovers (radians a second). */
const BOB_RATE = 1.3;

/**
 * The region the ship stands on at the ground: the one chosen, else the first formed region, which the camera comes
 * down over (the prototype stands it on the region you landed on). Null above the ground.
 */
export function standsOn(inputs: Pick<VoyageInputs, 'target' | 'planet'>): string | null {
  if (inputs.target.stop !== 'ground') return null;
  return inputs.target.regionId ?? inputs.planet?.labels[0]?.objectId ?? null;
}

/** What a parked ship steps clear of: everything named on screen, with at least {@link PARK_CLEARANCE} round it. */
export const avoidOf = (anchors: readonly SpaceAnchor[]) =>
  anchors
    .filter((anchor) => anchor.visible)
    .map((anchor) => ({ x: anchor.x, y: anchor.y, r: Math.max(PARK_CLEARANCE, anchor.radiusPx) }));

/**
 * Where the ship parks above the ground: standing on the region you landed on, round the globe, or low in the sky. (On
 * the ground it is always landed, and `groundHome` says where.)
 */
export function homeOf(
  frame: Pick<VoyageFrame, 'globe' | 'size' | 'sun'>,
  anchors: readonly SpaceAnchor[],
  regionId: string | null,
  seconds: number,
  reducedMotion = false,
  desktop = false,
  obstacles: readonly Disc[] = [],
): ShipHome {
  const { width, height } = frame.size;
  const globe = frame.globe;
  const region = anchors.find((anchor) => anchor.kind === 'region' && anchor.visible && anchor.id === regionId);
  if (region) return { x: region.x, y: region.y - REGION_RISE, size: REGION_SIZE, heading: 0 };
  // At a star the ship berths beside its sun, sized by it (the prototype's `berth`): up and to the right of it, or at the
  // first of the other three corners round it that no planet or station on screen is passing through. The home spring
  // glides it from one to the next, so a planet going by moves it aside, never under a finger.
  const sun = frame.sun;
  if (sun !== undefined && sun !== null && sun.radiusPx > 0) {
    const avoid = avoidOf(anchors);
    const size = Math.min(BERTH.largest, Math.max(BERTH.smallest, sun.radiusPx * BERTH.size));
    for (const [side, rise] of BERTH_CORNERS) {
      const x = sun.x + sun.radiusPx * BERTH.right * side;
      const y = sun.y - sun.radiusPx * BERTH.up * rise;
      if (avoid.every((disc) => Math.hypot(disc.x - x, disc.y - y) >= disc.r + size / 2))
        return { x, y, size, heading: BERTH.heading * side };
    }
  }
  if (globe !== null && globe.radiusPx > ORBIT_FROM_PX && globe.radiusPx < ORBIT_TO_PX) {
    const angle = seconds * ORBIT_RATE;
    return {
      x: globe.x + Math.cos(angle) * globe.radiusPx * ORBIT_WIDTH,
      y: globe.y + Math.sin(angle) * globe.radiusPx * ORBIT_HEIGHT - globe.radiusPx * ORBIT_RISE,
      size: ORBIT_SIZE,
      heading: Math.atan2(Math.cos(angle) * ORBIT_HEIGHT, -Math.sin(angle)) + Math.PI / 2,
    };
  }
  const avoid = avoidOf(anchors).concat(obstacles);
  // Low in the sky the ship hovers gently, as the prototype's does; with reduced motion it holds still.
  const bob = reducedMotion ? 0 : Math.sin(seconds * BOB_RATE) * BOB_HEIGHT;
  const spot = parkingSpot({ anchor: { x: width / 2, y: height * shipLayoutOf(desktop).parkAt }, avoid });
  return { ...spot, y: spot.y + bob, size: PARKED_SIZE, heading: 0 };
}
