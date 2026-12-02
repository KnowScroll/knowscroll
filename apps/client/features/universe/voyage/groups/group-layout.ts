/**
 * Where grouped stars sit on the device (#871). The server says which cluster each star is in and which supercluster
 * each cluster is in, once, in the order they formed (`PlaceGroups`, read by client-core's `readPlaceGroups`); where they
 * sit on screen is decided here, in scene units, the same units as `SpaceSystemDefinition.position`. Pure: no React, no
 * GPU, no clock, no randomness.
 *
 * **Append-only.** A star's place is a function of its ordinal in its cluster's list and its cluster's place; a cluster's
 * of its ordinal in its supercluster's list and its supercluster's place; a supercluster's of its ordinal in the list of
 * superclusters. Never of how many siblings there are, never of a centroid. So a star, a cluster or a supercluster
 * formed since the read, added at the end, never moves anything already placed.
 *
 * **Fixed spacing per level.** Each level is a golden-angle (sunflower) spiral at a pitch of its own, with ordinal 0 at
 * the parent's centre. The pitch is chosen so that a full group of the level below never reaches its neighbour's.
 * Nothing here grows with how much a group holds (a rule of the product: size never shows how much was read), so a
 * group's nominal radius is a constant of its level, not its members' extent.
 */

/** A place on the ground plane, in scene units. */
export interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

/** A group's centre and its nominal radius, in scene units. */
export interface GroupSpot extends GroundPoint {
  readonly radius: number;
}

/** What of a groups read the layout needs: ids and parents, every list in the order it formed. */
export interface GroupsShape {
  readonly superclusters: readonly { readonly id: string }[];
  readonly clusters: readonly { readonly id: string; readonly superclusterId: string }[];
  readonly stars: readonly { readonly systemId: string; readonly clusterId: string }[];
}

/** Where everything of a groups read sits. */
export interface GroupPlacement {
  readonly superclusters: ReadonlyMap<string, GroupSpot>;
  readonly clusters: ReadonlyMap<string, GroupSpot>;
  /** By the star's system id. */
  readonly stars: ReadonlyMap<string, GroundPoint>;
}

/**
 * Stars of a cluster the layout keeps clear of its neighbours. The server's cluster size is not bounded; this is what the
 * spacing is proven for. It is sized for today's catalogue (six stars) with room to grow, and kept small on purpose: the
 * radii below grow with it, and the camera, fog and detail rules were made for a universe tens of scene units across. A
 * larger catalogue gets a new layout version, not a quiet change of these numbers (a placed star never moves).
 */
export const CLUSTER_CAPACITY = 8;
/** Clusters of a supercluster the layout keeps clear of each other, sized the same way. */
export const SUPERCLUSTER_CAPACITY = 6;

/**
 * Scene units between two stars of a cluster at the closest. The server's lattice spacing is about 9.6 and a system with
 * its planets is about 4 units across (its outer orbit is at most 3.1 plus 1 of margin), so 11 leaves a clear lane
 * between two systems and clears the 10 the product asks for.
 */
export const STAR_PITCH = 11;
/**
 * How far past a star's own place anything of it is drawn: its outer orbit (at most 3.1), the margin the bounds add
 * (1), and a station past that orbit (clearance 1.1 and the station's own reach 1), rounded up.
 */
export const STAR_REACH = 5.5;
/**
 * The nominal radius of a cluster: where a full cluster's farthest star lies (`STAR_PITCH * sqrt(CLUSTER_CAPACITY - 1)`,
 * 29.1) plus `STAR_REACH`, 34.6, rounded up. A constant: a cluster of one star has the same radius as one of eight, so
 * nothing drawn from it shows how much was read.
 */
export const CLUSTER_RADIUS = 36;
/**
 * Scene units between two clusters of a supercluster at the closest: two cluster radii, which a full cluster's disc
 * needs not to touch its neighbour's, and 10 more as a lane of empty sky between them.
 */
export const CLUSTER_PITCH = 2 * CLUSTER_RADIUS + 10;
/**
 * The nominal radius of a supercluster: where a full supercluster's farthest cluster centre lies
 * (`CLUSTER_PITCH * sqrt(SUPERCLUSTER_CAPACITY - 1)`, 183.4) plus `CLUSTER_RADIUS`, 219.4, rounded up. A constant, as
 * for a cluster.
 */
export const SUPERCLUSTER_RADIUS = 220;
/** Scene units between two superclusters at the closest: two supercluster radii and 40 of empty sky between them. */
export const SUPERCLUSTER_PITCH = 2 * SUPERCLUSTER_RADIUS + 40;

/** The golden angle, in radians: the turn between two neighbouring places of a sunflower spiral. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Where ordinal `ordinal` sits round a centre at the origin: the sunflower spiral `pitch * sqrt(ordinal)` out at
 * `ordinal` golden angles, ordinal 0 at the centre. Its two closest places are 0 and 1, exactly `pitch` apart, and no
 * other pair is nearer (checked in the tests up to a thousand places), so `pitch` is the spacing the level keeps. The
 * radius grows only with the ordinal, never with how many places there are.
 *
 * The sine and cosine are the engine's: two engines may differ in the last digit, which is harmless because the layout
 * is worked out on the device every time and never kept or sent.
 */
export function spiralPoint(ordinal: number, pitch: number): GroundPoint {
  const radius = pitch * Math.sqrt(ordinal);
  const angle = ordinal * GOLDEN_ANGLE;
  return { x: radius * Math.cos(angle), z: radius * Math.sin(angle) };
}

const offset = (from: GroundPoint, ordinal: number, pitch: number): GroundPoint => {
  const step = spiralPoint(ordinal, pitch);
  return { x: from.x + step.x, z: from.z + step.z };
};

/** The next ordinal under a parent; every list is read once, in the order it formed. */
function nextOrdinal(counts: Map<string, number>, parentId: string): number {
  const ordinal = counts.get(parentId) ?? 0;
  counts.set(parentId, ordinal + 1);
  return ordinal;
}

/**
 * Places every supercluster, cluster and star of a groups read. A cluster whose supercluster the read does not hold, or
 * a star whose cluster it does not hold, is left out (a valid read has none), so it is placed like a star the read has
 * not seen yet.
 */
export function placeGroups(groups: GroupsShape): GroupPlacement {
  const superclusters = new Map<string, GroupSpot>();
  groups.superclusters.forEach((group, ordinal) => {
    const centre = spiralPoint(ordinal, SUPERCLUSTER_PITCH);
    superclusters.set(group.id, { ...centre, radius: SUPERCLUSTER_RADIUS });
  });
  const clusters = new Map<string, GroupSpot>();
  const clustersIn = new Map<string, number>();
  for (const group of groups.clusters) {
    const parent = superclusters.get(group.superclusterId);
    if (parent === undefined) continue;
    const centre = offset(parent, nextOrdinal(clustersIn, group.superclusterId), CLUSTER_PITCH);
    clusters.set(group.id, { ...centre, radius: CLUSTER_RADIUS });
  }
  const stars = new Map<string, GroundPoint>();
  const starsIn = new Map<string, number>();
  for (const star of groups.stars) {
    const parent = clusters.get(star.clusterId);
    if (parent === undefined || stars.has(star.systemId)) continue;
    stars.set(star.systemId, offset(parent, nextOrdinal(starsIn, star.clusterId), STAR_PITCH));
  }
  return {
    superclusters,
    clusters,
    stars,
  };
}

/**
 * Where stars the read does not hold yet are parked (a star formed since the read), a constant far from every supercluster:
 * a supercluster's centre is at most `SUPERCLUSTER_PITCH * sqrt(1000)` (the server holds at most a thousand groups) from the
 * origin, 15,200 or so, and this is 20,000 out, so no supercluster ever takes it however many form.
 */
export const SPARE_CENTRE: GroundPoint = { x: 20_000, z: 0 };
/** How many places the parking spiral has; a star's own id picks one, so two stars share one only by a rare collision. */
const SPARE_SLOTS = 1024;

/** A number from a string, the same on every device: FNV-1a. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193) >>> 0;
  return hash;
}

/**
 * Where the star `systemId` is parked while the read does not hold it. A function of the star alone: another star joining the
 * read (or a supercluster forming) moves no other parked star, and the star is where it was until its own group places it.
 * Parked stars are out of sight and out of the frame (`layOutUniverse` leaves them out of its bounds); this is only so two
 * of them are not drawn on one spot.
 */
export function spareStarPoint(systemId: string): GroundPoint {
  return offset(SPARE_CENTRE, hashOf(systemId) % SPARE_SLOTS, STAR_PITCH);
}
