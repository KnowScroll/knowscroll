/**
 * Where each place stands for the camera: a chain of links, one per place the target is in (its planet, its star, the
 * whole universe), each a point to look at and how far away to look from. A flight moves along two chains
 * (`flight.ts`); a stop is a distance on its own chain. Pure and free of three.js: the driver hands it the live
 * positions it needs.
 */
import { distanceOf, FIELD_OF_VIEW, rigPose, type RigFocus, type Vec3 } from '../space/camera-rig';
import type { Chain } from './flight';
import { STOPS, type VoyageTarget } from './ladder';
import { CLUSTER_RADIUS, SUPERCLUSTER_RADIUS } from './groups/group-layout';
import { homeRadiusFor } from './outer/friend-field';

/** A width and a height, in layout points. */
export interface ViewSize {
  readonly width: number;
  readonly height: number;
}

/**
 * A star is seen from farther than the map's System view framed it: in the prototype its sun is a small bright ball
 * with its planets round it, not a disc filling a third of the screen.
 */
export const STAR_DISTANCE_SCALE = 1.6;
/*
 * How the camera distances of a planet and of its ground follow from the screen: the prototype's `DPL` and `DSF`, with
 * `WMIN = min(width, 0.62 * height)`. From orbit the globe is 0.36 of `WMIN` across in radius, `F * RP / (0.36 * WMIN)`;
 * on the ground it spans `RSF = max(1.25 * WMIN, 0.54 * diagonal)`.
 */
/** The share of `WMIN` that a planet's radius spans from orbit. */
const ORBIT_RADIUS_SHARE = 0.36;
/** The share of the view's height that `WMIN` allows (the prototype's `0.62 * H`). */
const SHORT_SIDE_OF_HEIGHT = 0.62;
/** On the ground the planet spans this many `WMIN` ... */
const GROUND_SHORT_SIDES = 1.25;
/** ... or this share of the view's diagonal, whichever is more. */
const GROUND_DIAGONALS = 0.54;
/**
 * The outer stop stands this many times as far from the whole universe as its own stop does (the prototype's `DMUL`),
 * on the same link: it is only a distance, as the ground is.
 */
export const OUTER_SCALE = 3.3;
/**
 * At the outer stop your whole universe, forming clouds included, takes at most this share of the bubble the outer
 * layer may draw round it, so nothing of it is drawn outside the bubble or over a friend's.
 */
const OUTER_FILL = 0.9;
/**
 * Your universe as the whole web (`web/`): its radius is this many times the reach of your stars, so your stars are one
 * knot of a web many times wider than they are. Only where the screen has a web stop (`ChainPlaces.web`).
 */
export const WEB_SPAN = 6;
/**
 * The same for a universe whose stars have groups (#871): its reach already holds the superclusters' nominal discs, which
 * are many times wider than a few stars, so the web is this many times that. Small, so the superclusters spread over the
 * web as the mock's do, each seen at the web stop as its shape and named and tapped one by one, rather than gathered at
 * its middle.
 */
export const WEB_SPAN_WITH_GROUPS = 1.5;
/** At the web stop the web's radius on screen is this share of the width, at most this share of the height (the mock's). */
const WEB_WIDTH_SHARE = 0.43;
const WEB_HEIGHT_SHARE = 0.36;
/** The web stop is never nearer than this many times the universe stop's distance. */
const WEB_LEAST_SCALE = 2;
/** Each link of a chain is at least this much farther than the one before it. */
const LINK_GROWTH = 1.25;

/**
 * The field of view on the ground, degrees: a longer lens than the sky's, so the land is seen nearly from above, at
 * close to the prototype's flat map's scale, and still curves away at the edges. The camera narrows to it as it falls
 * from the planet to the ground (`voyage-view.ts`, `fieldOfView`).
 */
export const GROUND_FIELD_OF_VIEW = 24;

/** Pixels on screen for one scene unit at one unit of distance: the camera's focal length in layout points. */
export const focalOf = (size: { readonly height: number }, fieldOfView = FIELD_OF_VIEW): number =>
  size.height / 2 / Math.tan(((fieldOfView / 2) * Math.PI) / 180);

/**
 * The camera distances of a planet and of the ground for a planet of `radius`, after the prototype: from orbit the
 * globe is {@link ORBIT_RADIUS_SHARE} of the short side across in radius; on the ground, seen through the ground's
 * longer lens, it is larger than the screen.
 */
export function planetDistances(
  radius: number,
  size: ViewSize,
  room: GlobeRoom | null = null,
): { readonly planet: number; readonly ground: number } {
  const short = Math.min(size.width, SHORT_SIDE_OF_HEIGHT * size.height);
  const ground = Math.max(GROUND_SHORT_SIDES * short, GROUND_DIAGONALS * Math.hypot(size.width, size.height));
  return {
    planet: (focalOf(size) * radius) / globeHold(size, room).radiusPx,
    ground: (focalOf(size, GROUND_FIELD_OF_VIEW) * radius) / ground,
  };
}

/** The band of the screen a globe seen from orbit must keep within, from the top, in layout points. */
export interface GlobeRoom {
  /** Where the header's block ends. */
  readonly top: number;
  /** The lowest its edge may reach: its caption stands under it. */
  readonly bottom: number;
}

/** A globe from orbit is never held smaller than this share of its usual size, whatever room the chips leave ... */
const GLOBE_LEAST_SHARE = 0.6;
/**
 * The on-screen radius from which a globe's regions are named and can be tapped (`planet-close-up.ts` reads it too). A
 * globe held small for its caption never goes under it, with a little to spare, or its regions would vanish.
 */
export const GLOBE_NAMED_FROM_PX = 90;
const GLOBE_NAMED_SPARE_PX = 4;

/**
 * How the camera holds a planet's globe from orbit: its radius on screen and the height of its centre. Usually
 * {@link ORBIT_RADIUS_SHARE} of `WMIN`, centred at the stop's `heldAt`. Where its edge would reach below `room.bottom`
 * (a short phone, whose chips leave the caption too little room under a globe of the usual size), it is the largest globe
 * that fits between the header and that edge, raised from its usual centre only as far as it must be, and never under
 * {@link GLOBE_LEAST_SHARE} of the usual size nor so small its regions lose their names (then it may still meet the
 * caption). As the room narrows the globe changes
 * continuously, so the camera's ease never sees a jump.
 */
export function globeHold(
  size: ViewSize,
  room: GlobeRoom | null = null,
): { readonly radiusPx: number; readonly centreY: number } {
  const usual = ORBIT_RADIUS_SHARE * Math.min(size.width, SHORT_SIDE_OF_HEIGHT * size.height);
  const centre = STOPS.planet.heldAt * size.height;
  if (room === null || centre + usual <= room.bottom) return { radiusPx: usual, centreY: centre };
  const fits = Math.max(room.bottom - centre, (room.bottom - room.top) / 2);
  const least = Math.min(usual, Math.max(GLOBE_LEAST_SHARE * usual, GLOBE_NAMED_FROM_PX + GLOBE_NAMED_SPARE_PX));
  const radiusPx = Math.max(least, Math.min(usual, fits));
  // Raised as far as the edge asks, never above the header's line, and never lowered below its usual centre.
  return { radiusPx, centreY: Math.min(centre, Math.max(room.top + radiusPx, room.bottom - radiusPx)) };
}

/**
 * How far below a globe seen from orbit its caption stands (the prototype's `+ 30`): a region's 48 px target reaches 24
 * below its point, so none of them lies under the caption.
 */
export const CAPTION_BELOW_GLOBE = 30;

/**
 * The height from the top at which a planet's caption stands under the globe seen from orbit: the globe's bottom edge
 * (`heldAt` of the height down, {@link ORBIT_RADIUS_SHARE} of the short side in radius, as the camera places it) and
 * {@link CAPTION_BELOW_GLOBE}. Reads where the camera puts the globe; it does not move it.
 */
export const captionBelowGlobe = (size: ViewSize): number => {
  const short = Math.min(size.width, SHORT_SIDE_OF_HEIGHT * size.height);
  return STOPS.planet.heldAt * size.height + ORBIT_RADIUS_SHARE * short + CAPTION_BELOW_GLOBE;
};

/** The id of the whole universe in a chain's `ids`: the last place of every chain. */
export const UNIVERSE_ID = 'universe';

/** A link per place the chain passes through, with ids so two chains can be compared. */
export interface PlacedChain {
  /** The places of the chain, innermost first; the last is always {@link UNIVERSE_ID}. */
  readonly ids: readonly string[];
  readonly chain: Chain;
  /** How far from its first place the camera stands at the target's stop. */
  readonly stopDistance: number;
  /** The radius of the target's planet, when the chain holds one. */
  readonly planetRadius: number | null;
}

/** What a chain needs to know of the scene: where the whole universe, a star and a planet are. */
export interface ChainPlaces {
  readonly universeFocus: Extract<RigFocus, { kind: 'universe' }>;
  /** How far anything of the universe is drawn from the focus's centre (`UniverseSpace.wholeReach`); absent, the focus's own reach. */
  readonly wholeReach?: number;
  readonly systemFocus: (systemId: string) => Extract<RigFocus, { kind: 'system' }> | undefined;
  /** A planet's position now (it orbits) and its radius, in scene units; undefined for one the scene does not hold. */
  readonly planetAt: (planetId: string) => { readonly position: Vec3; readonly radius: number } | undefined;
  /** The band a globe seen from orbit must keep within (`globeHold`); absent or null, its usual size and place. */
  readonly globeRoom?: GlobeRoom | null;
  /**
   * This Universe has a web stop (your own, 3D, at least one star): the web stands between the universe stop and the outer
   * stop, and the outer stop is measured from it. Absent or false, the outer stop is measured from the universe stop and
   * there is no web, as it was.
   */
  readonly web?: boolean;
  /** Your stars' superclusters and clusters (#871), where they have groups; absent, the chain goes from a star to the universe. */
  readonly groups?: GroupChains;
  /** Your galaxies (#928); absent, no star is one and every chain is as it was. */
  readonly galaxies?: GalaxyChains;
}

/**
 * How far the camera stands at each stop of a galaxy (`galaxy/galaxy-stops.ts`, `galaxyDistances`): the cluster it stands in,
 * the galaxy, its heart (the black hole), one of its stars, a planet of the star, and the ground (the gallery's only).
 */
export type GalaxyStopDistances = Readonly<
  Record<'cluster' | 'galaxy' | 'heart' | 'star' | 'planet' | 'ground', number>
>;

/** The id the chain of the black hole of galaxy `systemId` gives its first place. */
export const heartIdOf = (systemId: string): string => `${systemId}:heart`;

/**
 * What a chain needs to know of your galaxies (`voyage/galaxy/`): which systems are one, how far the camera stands at each of
 * its stops, and where its stars and their planets are this frame (they turn with the galaxy and go round their suns).
 */
export interface GalaxyChains {
  readonly has: (systemId: string) => boolean;
  /** The camera's distance at each stop of a galaxy, for a view of this size. */
  readonly distances: (size: ViewSize) => GalaxyStopDistances;
  /** Where the star of topic `topicId` of galaxy `systemId` stands now, in scene units; undefined for a topic it does not hold. */
  readonly star: (systemId: string, topicId: string) => Vec3 | undefined;
  /** Where a planet (a facet) of that star stands now. */
  readonly planet: (systemId: string, topicId: string, regionId: string) => Vec3 | undefined;
  /** A planet of a galaxy's star as it is drawn: its radius, scene units. */
  readonly planetRadius: number;
}

/** What a chain needs to know of your groups: which a star is in, and where each is (`voyage/groups/group-layout.ts`). */
export interface GroupChains {
  /** The cluster a star is in and that cluster's supercluster; undefined for a star no group holds yet. */
  readonly of: (systemId: string) => { readonly cluster: string; readonly supercluster: string } | undefined;
  /** The supercluster a cluster is in. */
  readonly superclusterOf: (clusterId: string) => string | undefined;
  /** A group's centre on the ground and its nominal radius, in scene units; undefined for an id no group has. */
  readonly spot: (groupId: string) => { readonly x: number; readonly z: number; readonly radius: number } | undefined;
}

/** The web's radius in scene units: {@link WEB_SPAN} times the reach of the stars (and clouds) it holds. */
export function webRadiusOf(places: ChainPlaces): number {
  const focus = places.universeFocus;
  const span = places.groups === undefined ? WEB_SPAN : WEB_SPAN_WITH_GROUPS;
  return span * (places.wholeReach ?? Math.max(focus.halfWidth, focus.halfDepth));
}

/**
 * How far the web stop stands from the whole universe: far enough that the web takes {@link WEB_WIDTH_SHARE} of the
 * width (at most {@link WEB_HEIGHT_SHARE} of the height) as its radius, and never under {@link WEB_LEAST_SCALE} times
 * the universe stop's own distance.
 */
export function webDistance(universeDistance: number, places: ChainPlaces, size: ViewSize): number {
  const radiusPx = Math.min(WEB_WIDTH_SHARE * size.width, WEB_HEIGHT_SHARE * size.height);
  return Math.max(universeDistance * WEB_LEAST_SCALE, (webRadiusOf(places) * focalOf(size)) / radiusPx);
}

/**
 * How far the outer stop stands from the whole universe: {@link OUTER_SCALE} times its own stop, as the prototype does,
 * or farther when that would draw your universe wider than its bubble. A wide screen frames the universe's own stop
 * from nearer (it fits the width), so on a desktop 3.3 times that left the suns and clouds outside the bubble. Where
 * there is a web stop (`places.web`) the same is measured from the web stop, and the bubble holds the web.
 */
export function outerDistance(universeDistance: number, places: ChainPlaces, size: ViewSize): number {
  if (places.web === true) {
    // The web is what the outer stop looks at: its bubble holds the web, and it stands the usual multiple beyond the web stop.
    const fitsWeb = (webRadiusOf(places) * focalOf(size)) / (homeRadiusFor(size) * OUTER_FILL);
    return Math.max(webDistance(universeDistance, places, size) * OUTER_SCALE, fitsWeb);
  }
  const focus = places.universeFocus;
  const reach = places.wholeReach ?? Math.max(focus.halfWidth, focus.halfDepth);
  const fits = (reach * focalOf(size)) / (homeRadiusFor(size) * OUTER_FILL);
  return Math.max(universeDistance * OUTER_SCALE, fits);
}

/** Makes every link farther than the one before, so the focus never has to move along a link of no length. */
export function increasing(chain: Chain): Chain {
  const result: { distance: number; point: Vec3 }[] = [];
  for (const link of chain) {
    const floor = result.length === 0 ? 0 : result[result.length - 1]!.distance * LINK_GROWTH;
    result.push({ distance: Math.max(link.distance, floor), point: link.point });
  }
  return result;
}

const CENTRED = { x: 0, y: 0, scale: 1 } as const;

/**
 * How far a cluster's stop stands from its centre: the nominal radius of a cluster (`CLUSTER_RADIUS`, the same for every
 * cluster) framed like a small universe. The drawn supercluster fades out as the camera comes in from here to a star.
 */
export function clusterStopDistance(size: ViewSize): number {
  return groupStopDistance(CLUSTER_RADIUS, size);
}

/** How far a supercluster's stop stands from its centre, the same for every supercluster: its nominal radius framed. */
export function superclusterStopDistance(size: ViewSize): number {
  return groupStopDistance(SUPERCLUSTER_RADIUS, size);
}

function groupStopDistance(radius: number, size: ViewSize): number {
  const focus = { kind: 'universe' as const, center: { x: 0, z: 0 }, halfWidth: radius, halfDepth: radius };
  return distanceOf(rigPose({ focus, frame: CENTRED, ...size }));
}

/**
 * The chain of a target: its planet (if any), its star (if any) and the whole universe, with how far from the first the
 * camera stands at the target's stop. A place the scene does not hold ends the chain at the place above it.
 */
export function chainOf(target: VoyageTarget, places: ChainPlaces, size: ViewSize): PlacedChain {
  const universe = rigPose({ focus: places.universeFocus, frame: CENTRED, ...size });
  const universeLink = { distance: distanceOf(universe), point: universe.target };
  /** A group's link: its nominal radius framed like a small universe, so a group of one star stands as far as one of eight. */
  const groupLink = (groupId: string) => {
    const spot = places.groups?.spot(groupId);
    if (spot === undefined) return undefined;
    const focus = { kind: 'universe' as const, center: spot, halfWidth: spot.radius, halfDepth: spot.radius };
    const pose = rigPose({ focus, frame: CENTRED, ...size });
    return { id: groupId, link: { distance: distanceOf(pose), point: pose.target } };
  };
  /** The links above a star, or above a cluster: its cluster (if asked), its supercluster, then the universe. */
  const above = (clusterId: string, withCluster: boolean) => {
    const cluster = groupLink(clusterId);
    const supercluster = groupLink(places.groups?.superclusterOf(clusterId) ?? '');
    const links = [...(withCluster && cluster ? [cluster] : []), ...(supercluster ? [supercluster] : [])];
    return { ids: links.map((entry) => entry.id), chain: links.map((entry) => entry.link) };
  };
  if ((target.stop === 'supercluster' || target.stop === 'cluster') && target.groupId) {
    const groups =
      target.stop === 'cluster'
        ? above(target.groupId, true)
        : { ids: [target.groupId], chain: [groupLink(target.groupId)?.link].filter((link) => link !== undefined) };
    if (groups.chain.length > 0) {
      const chain = increasing([...groups.chain, universeLink]);
      return { ids: [...groups.ids, UNIVERSE_ID], chain, stopDistance: chain[0]!.distance, planetRadius: null };
    }
  }
  const systemFocus = target.systemId === null ? undefined : places.systemFocus(target.systemId);
  if (
    target.stop === 'outer' ||
    target.stop === 'web' ||
    target.stop === 'universe' ||
    systemFocus === undefined ||
    target.systemId === null
  )
    return {
      ids: [UNIVERSE_ID],
      chain: [universeLink],
      stopDistance:
        target.stop === 'outer'
          ? outerDistance(universeLink.distance, places, size)
          : target.stop === 'web' && places.web === true
            ? webDistance(universeLink.distance, places, size)
            : universeLink.distance,
      planetRadius: null,
    };
  const system = rigPose({ focus: systemFocus, frame: CENTRED, ...size });
  const systemLink = { distance: distanceOf(system) * STAR_DISTANCE_SCALE, point: system.target };
  // A grouped star sits in its cluster and supercluster, so a flight between stars of two groups climbs to the group they share.
  const membership = places.groups?.of(target.systemId);
  const groups = membership === undefined ? { ids: [], chain: [] } : above(membership.cluster, true);
  if (places.galaxies?.has(target.systemId) === true) {
    // A galaxy's own links stand between its cluster's and the universe's: the heart (the black hole), the topic's star at its
    // slot, a facet's planet by that star, all inside the galaxy.
    const galaxy = places.galaxies;
    const systemId: string = target.systemId;
    const stops = galaxy.distances(size);
    const heart = { distance: stops.heart, point: system.target };
    const whole = { distance: stops.galaxy, point: system.target };
    const topicStar = target.planetId === null ? undefined : galaxy.star(systemId, target.planetId);
    const facet =
      target.planetId === null || target.regionId === null
        ? undefined
        : galaxy.planet(systemId, target.planetId, target.regionId);
    const out = { ids: [...groups.ids, UNIVERSE_ID], links: [...groups.chain, universeLink] };
    const place = (
      own: { id: string; link: { distance: number; point: Vec3 } }[],
      stopDistance: number,
      radius: number | null,
    ) => ({
      ids: [...own.map((link) => link.id), systemId, ...out.ids],
      chain: increasing([...own.map((link) => link.link), whole, ...out.links]),
      stopDistance,
      planetRadius: radius,
    });
    if (target.planetId !== null && topicStar !== undefined) {
      const star = { id: target.planetId, link: { distance: stops.star, point: topicStar } };
      if (target.regionId !== null && facet !== undefined)
        return place(
          [{ id: target.regionId, link: { distance: stops.planet, point: facet } }, star],
          stops.planet,
          galaxy.planetRadius,
        );
      return place([star], stops.star, null);
    }
    if (target.heart === true) return place([{ id: heartIdOf(systemId), link: heart }], stops.heart, null);
    return place([], stops.galaxy, null);
  }
  const planet = target.planetId === null ? undefined : places.planetAt(target.planetId);
  if (target.stop === 'star' || planet === undefined || target.planetId === null)
    return {
      ids: [target.systemId, ...groups.ids, UNIVERSE_ID],
      chain: increasing([systemLink, ...groups.chain, universeLink]),
      stopDistance: systemLink.distance,
      planetRadius: null,
    };
  const distances = planetDistances(planet.radius, size, places.globeRoom ?? null);
  const chain = increasing([
    { distance: distances.planet, point: planet.position },
    systemLink,
    ...groups.chain,
    universeLink,
  ]);
  return {
    ids: [target.planetId, target.systemId, ...groups.ids, UNIVERSE_ID],
    chain,
    stopDistance: target.stop === 'ground' ? distances.ground : chain[0]!.distance,
    planetRadius: planet.radius,
  };
}

/**
 * The distance of the first place both chains hold, when neither end holds the other: a flight between two places of
 * one star climbs to that star's distance and comes down again. Null when one end is inside the other.
 */
export function peakOf(from: PlacedChain, to: PlacedChain): number | null {
  if (to.ids.includes(from.ids[0]!) || from.ids.includes(to.ids[0]!)) return null;
  const shared = to.ids.findIndex((id) => from.ids.includes(id));
  return shared < 0 ? null : to.chain[shared]!.distance;
}
