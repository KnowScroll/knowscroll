import type { RoomStation } from '@knowscroll/contracts';
import type { PlanetLook, SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import type { RigFocus } from './camera-rig';
import { seededRandom } from './paint';
import type { HazeFamily, PlanetType } from './planet-genome';
import type {
  SpaceDefinition,
  SpaceDustDefinition,
  SpacePlanetDefinition,
  SpaceStationDefinition,
  SpaceSystemDefinition,
} from './space-definition';
import { isQuiet, type UniverseIndex } from '../universe-layout';
import { spareStarPoint, type GroupPlacement } from '../voyage/groups/group-layout';

/**
 * What the Universe's space views draw, worked out from the places the server projected. Pure: no
 * React, no GPU, no clock. Every position comes from a persisted anchor and a seed, never from how
 * many places there are, how recent they are or how much was read, so a place keeps its spot when
 * others arrive and size never encodes reading (D-006 m).
 *
 * The *look* (planet type, hue, rings, moon, system haze) is the server's, given once (D-102, D-103).
 * This file only places and sizes; it never picks a look. A place the server has not given a look
 * to (a friend's visit, a world not backfilled yet) is drawn with the plain look at the bottom.
 *
 * One exception to "every position is an anchor": given a groups placement (`voyage/groups/`, #871), a system's position is
 * its place in its cluster instead. Only the position moves; the descriptors, and so the planets, stay the server's.
 */

/** Scene units between two lattice slots (the projector's slots are 300 world units apart). */
const SLOT_UNITS = 3.2;
const LATTICE = 300;
/** Decorative wander of a system off its slot, in scene units, from its own seed. */
const SYSTEM_JITTER = 0.7;
const INNER_ORBIT = 1.5;
const ORBIT_STEP = 0.65;
const ORBIT_WOBBLE = 0.3;
const STATION_CLEARANCE = 1.1;
const DEFAULT_SPEED = 0.1;

/** The looks a screen draws: the server's, from the scene read (D-102), or a friend's, derived on this device (D-114). */
export function looksOfState(state: {
  readonly looks?: readonly SceneLook[];
  readonly read: { readonly snapshot?: { readonly read: { readonly looks?: readonly SceneLook[] } } };
}): readonly SceneLook[] | undefined {
  return state.looks ?? state.read.snapshot?.read.looks;
}

/** The looks of a read, by object id. */
export function looksById(looks: readonly SceneLook[] | undefined): ReadonlyMap<string, SceneLook> {
  return new Map((looks ?? []).map((look) => [look.objectId, look]));
}

/** The plain colour set a palette stands for, for a place that has no look yet. */
export const PLAIN_TYPE: Readonly<Record<SceneDescriptor['palette'], PlanetType>> = {
  sage: 'lush',
  ochre: 'barren',
  cobalt: 'ocean',
};
const PLAIN_HAZE: HazeFamily = 'teal';

const unit = (seed: string, salt: string): number => seededRandom(seed + salt)();

function planetLookOf(
  descriptor: SceneDescriptor,
  looks: ReadonlyMap<string, SceneLook>,
): Pick<SpacePlanetDefinition, 'type' | 'rings' | 'moon' | 'hueShift' | 'variant'> {
  const look = looks.get(descriptor.objectId);
  if (look?.kind === 'planet') {
    const planet: PlanetLook = look;
    return {
      type: planet.type,
      rings: planet.rings,
      moon: planet.moon,
      hueShift: planet.hueShift,
      variant: planet.variant,
    };
  }
  return { type: PLAIN_TYPE[descriptor.palette], hueShift: 0 };
}

function hazeOf(system: SceneDescriptor, looks: ReadonlyMap<string, SceneLook>): HazeFamily {
  const look = looks.get(system.objectId);
  return look?.kind === 'system' ? look.haze : PLAIN_HAZE;
}

const planeDistance = (from: { x: number; y: number }, to: { x: number; y: number }): number =>
  Math.hypot(from.x - to.x, from.y - to.y);

/** A planet sits on the orbit whose band matches its distance from the star on the lattice. */
function bandOf(distance: number): 0 | 1 | 2 {
  return distance < LATTICE * 1.2 ? 0 : distance < LATTICE * 2.4 ? 1 : 2;
}

function placePlanet(
  planet: SceneDescriptor,
  origin: { x: number; y: number },
  lately: boolean,
  looks: ReadonlyMap<string, SceneLook>,
): SpacePlanetDefinition {
  const distance = planeDistance(planet.anchor, origin);
  const orbitRadius = INNER_ORBIT + bandOf(distance) * ORBIT_STEP + unit(planet.seed, 'orbit') * ORBIT_WOBBLE;
  return {
    id: planet.objectId,
    name: planet.label,
    orbitRadius,
    startAngle: Math.atan2(planet.anchor.y - origin.y, planet.anchor.x - origin.x),
    ...planetLookOf(planet, looks),
    ...(lately && isQuiet(planet) ? { calm: true } : {}),
  };
}

function placeSystem(
  system: SceneDescriptor,
  index: UniverseIndex,
  lately: boolean,
  looks: ReadonlyMap<string, SceneLook>,
): SpaceSystemDefinition {
  const star = index.stars.get(system.objectId);
  const origin = (star ?? system).anchor;
  const planets = (index.planets.get(system.objectId) ?? []).map((planet) =>
    placePlanet(planet, origin, lately, looks),
  );
  return {
    id: system.objectId,
    name: system.label,
    family: hazeOf(system, looks),
    position: {
      x: (system.anchor.x / LATTICE) * SLOT_UNITS + (unit(system.seed, 'x') - 0.5) * 2 * SYSTEM_JITTER,
      z: (system.anchor.y / LATTICE) * SLOT_UNITS + (unit(system.seed, 'z') - 0.5) * 2 * SYSTEM_JITTER,
    },
    // Size comes from the seed alone, never from activity (D-006 m).
    sunRadius: 0.7 + unit(system.seed, 'sun') * 0.14,
    planetRadius: 0.3,
    speed: DEFAULT_SPEED,
    orbitFalloff: 0.8,
    planets,
    ...(lately && isQuiet(system) ? { calm: true } : {}),
  };
}

/** The outermost orbit of a system; a system whose planets are not loaded yet has only its sun, so the inner orbit. */
const outerOrbitOf = (system: SpaceSystemDefinition): number => {
  let outer = INNER_ORBIT;
  for (const planet of system.planets) outer = Math.max(outer, planet.orbitRadius);
  return outer;
};

/** A station's body and its name's first letters, past its position, in scene units. */
const STATION_REACH = 1;

/** See {@link UniverseSpace.wholeReach}. A loop, as in `universeBounds`, so thousands of places never spread into one call. */
function wholeReachOf(
  bounds: { center: { x: number; z: number }; halfWidth: number; halfDepth: number },
  systems: readonly SpaceSystemDefinition[],
  stations: readonly SpaceStationDefinition[],
  dust: readonly SpaceDustDefinition[],
): number {
  const from = (position: { readonly x: number; readonly z: number }) =>
    Math.hypot(position.x - bounds.center.x, position.z - bounds.center.z);
  let reach = Math.max(bounds.halfWidth, bounds.halfDepth);
  for (const system of systems) reach = Math.max(reach, from(system.position) + outerOrbitOf(system) + 1);
  for (const station of stations) reach = Math.max(reach, from(station.position) + STATION_REACH);
  for (const cloud of dust) reach = Math.max(reach, from(cloud.position) + cloud.radius);
  return reach;
}

/** Where a station sits around its system, on the lower side so its name never meets the system's own. */
function placeStation(station: RoomStation, system: SpaceSystemDefinition, lately: boolean): SpaceStationDefinition {
  const hex = station.room.roomId.replaceAll('-', '');
  const share = Number.parseInt(hex.slice(20, 28), 16) / 0xffffffff;
  const angle = (24 + share * 132) * (Math.PI / 180);
  const planet = system.planets.find((candidate) => candidate.id === station.placement.planetId);
  const reach = (planet === undefined ? outerOrbitOf(system) : planet.orbitRadius) + STATION_CLEARANCE;
  return {
    id: station.room.roomId,
    name: station.room.name,
    systemId: system.id,
    ...(station.room.identity === undefined
      ? {}
      : { emblem: { emblem: station.room.identity.kit.emblem, palette: station.room.identity.kit.palette } }),
    ...(station.sky === undefined ? {} : { sky: station.sky }),
    ...(station.live === undefined ? {} : { live: station.live }),
    position: {
      x: system.position.x + Math.cos(angle) * reach,
      y: 0.6,
      z: system.position.z + Math.sin(angle) * reach,
    },
    ...(lately ? { calm: true } : {}),
  };
}

/** Half the area framed around the single dust cloud of U01 Emerging, in scene units (its radius is 4.6). */
const LONE_DUST_FRAME = 3.4;

/** A disc on the ground a grouped universe's frame must also hold: a supercluster's nominal reach. */
interface Disc {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * The centre and half extents of everything the whole-universe views must fit. `discs` are the superclusters of a grouped
 * universe (#871): their nominal radii are held too, so the whole universe is always at least as wide as the supercluster
 * the camera stands in, whatever few stars it holds, and the web and the outer stop stand farther out than every group stop.
 */
function universeBounds(
  systems: readonly SpaceSystemDefinition[],
  loneDust: boolean,
  discs: readonly Disc[] = [],
): {
  center: { x: number; z: number };
  halfWidth: number;
  halfDepth: number;
} {
  // The lone cloud of U01 Emerging is drawn past both edges of a phone, so it is framed tighter than its radius.
  if (systems.length === 0) {
    const half = loneDust ? LONE_DUST_FRAME : 6;
    return { center: { x: 0, z: 0 }, halfWidth: half, halfDepth: half };
  }
  // A loop, not `Math.min(...systems)`: spreading thousands of systems into one call is a stack away from failing.
  let left = Infinity;
  let right = -Infinity;
  let near = Infinity;
  let far = -Infinity;
  for (const system of systems) {
    const reach = outerOrbitOf(system) + 1;
    left = Math.min(left, system.position.x - reach);
    right = Math.max(right, system.position.x + reach);
    near = Math.min(near, system.position.z - reach);
    far = Math.max(far, system.position.z + reach);
  }
  for (const disc of discs) {
    left = Math.min(left, disc.x - disc.radius);
    right = Math.max(right, disc.x + disc.radius);
    near = Math.min(near, disc.z - disc.radius);
    far = Math.max(far, disc.z + disc.radius);
  }
  return {
    center: { x: (left + right) / 2, z: (near + far) / 2 },
    halfWidth: Math.max((right - left) / 2, 6),
    halfDepth: Math.max((far - near) / 2, 6),
  };
}

/** Clouds of dust: one large cloud when nothing else exists (U01 Emerging), else small ones past the systems. */
function placeDust(
  cueIds: readonly string[],
  hasSystems: boolean,
  bounds: { center: { x: number; z: number }; halfWidth: number; halfDepth: number },
): readonly SpaceDustDefinition[] {
  const ids = [...cueIds].sort();
  if (ids.length === 1 && !hasSystems && ids[0] !== undefined)
    return [{ id: ids[0], position: { x: 0, y: 0, z: 0 }, radius: 4.6, dots: 4200 }];
  return ids.map((id) => {
    const angle = unit(id, 'angle') * Math.PI * 2;
    const reach = Math.max(bounds.halfWidth, bounds.halfDepth) + 4 + unit(id, 'reach') * 4;
    return {
      id,
      position: {
        x: bounds.center.x + Math.cos(angle) * reach,
        y: 0.5,
        z: bounds.center.z + Math.sin(angle) * reach * 0.8,
      },
      radius: 2.6,
      dots: 700,
    };
  });
}

/** The planet that holds the last place: itself, or the planet of a region. Nothing for a system. */
export function shipPlanetOf(index: UniverseIndex, lastPlaceId: string | undefined): string | undefined {
  const place = lastPlaceId === undefined ? undefined : index.byId.get(lastPlaceId);
  if (place?.kind === 'planet') return place.objectId;
  return place?.kind === 'region' ? place.parentId : undefined;
}

export interface UniverseSpaceInput {
  readonly index: UniverseIndex;
  readonly looks: ReadonlyMap<string, SceneLook>;
  readonly stations: readonly RoomStation[];
  readonly dustCueIds: readonly string[];
  /** The Lately lens: quiet places draw calm, and the ship is not shown. */
  readonly lately: boolean;
  readonly lastPlaceId: string | undefined;
  /**
   * Where a groups read puts each grouped star (`voyage/groups/group-layout.ts`, #871). When given, it replaces each
   * system's position, so stations, dust, bounds and the reach follow; when absent, or when it holds no star yet ("no groups
   * yet"), every system stays at the server's lattice slot, exactly as before groups existed.
   */
  readonly groups?: GroupPlacement;
}

/** What the space views need beyond the definition: where to aim the camera. */
export interface UniverseSpace {
  readonly definition: SpaceDefinition;
  readonly universeFocus: Extract<RigFocus, { kind: 'universe' }>;
  /**
   * How far from the universe focus's centre, in scene units across the ground plane, anything of the universe is drawn:
   * every system's outer orbit, every station and every forming cloud. The clouds sit past the focus's edges on purpose
   * (`placeDust`), so this is wider than the focus. The voyage's outer stop fits this inside your universe's bubble.
   */
  readonly wholeReach: number;
  /** The focus of a System view, by system id. */
  readonly systemFocus: (systemId: string) => Extract<RigFocus, { kind: 'system' }> | undefined;
}

/**
 * Moves each system to its place in a groups read. Only `position` changes: the planets keep the angles and bands the
 * server's anchors gave them, which are relative to their own star. A system the read does not hold (a star formed since
 * the read) is parked at a spot of its own far from every group (`spareStarPoint`), which depends on that star alone, so
 * nothing parked moves when another star is grouped.
 */
function groupedPositions(
  systems: readonly SpaceSystemDefinition[],
  groups: GroupPlacement,
): readonly SpaceSystemDefinition[] {
  if (groups.stars.size === 0) return systems;
  return systems.map((system) => {
    const spot = groups.stars.get(system.id) ?? spareStarPoint(system.id);
    return { ...system, position: { x: spot.x, z: spot.z } };
  });
}

/** Lays out the whole universe in scene units, for the Overview, Far and every System view. */
export function layOutUniverse(input: UniverseSpaceInput): UniverseSpace {
  const { index, looks, lately, groups } = input;
  const placed = index.systems.map((system) => placeSystem(system, index, lately, looks));
  const systems = groups === undefined ? placed : groupedPositions(placed, groups);
  const byId = new Map(systems.map((system) => [system.id, system]));
  const stations = input.stations.flatMap((station) => {
    const home = byId.get(station.placement.systemId);
    return home === undefined ? [] : [placeStation(station, home, lately)];
  });
  const loneDust = input.dustCueIds.length === 1;
  const grouped = groups !== undefined && groups.stars.size > 0;
  // Stars the read does not hold yet are parked out of sight and out of the frame: they neither widen the bounds nor move the
  // dust, and the frame does not jump when the read places them.
  const framed = grouped ? systems.filter((system) => groups.stars.has(system.id)) : systems;
  const framedIds = new Set(framed.map((system) => system.id));
  const framedStations = grouped ? stations.filter((station) => framedIds.has(station.systemId)) : stations;
  // Dust belongs to no group: it stays where it was drawn (past the stars), the frame alone is wider for a grouped universe.
  const starBounds = universeBounds(framed, loneDust);
  const dust = placeDust(input.dustCueIds, framed.length > 0, starBounds);
  const bounds = grouped ? universeBounds(framed, loneDust, [...groups.superclusters.values()]) : starBounds;
  const shipPlanetId = lately ? undefined : shipPlanetOf(index, input.lastPlaceId);
  return {
    definition: {
      camera: { position: [0, 22, 46], target: [0, 0, 2], drift: 0.9, fogRange: [46, 105] },
      systems,
      stations,
      dust,
      ...(shipPlanetId === undefined ? {} : { shipPlanetId }),
    },
    universeFocus: {
      kind: 'universe',
      center: bounds.center,
      halfWidth: bounds.halfWidth,
      halfDepth: bounds.halfDepth,
    },
    wholeReach: wholeReachOf(bounds, framed, framedStations, dust),
    systemFocus(systemId) {
      const system = byId.get(systemId);
      if (system === undefined) return undefined;
      const reach = Math.max(
        outerOrbitOf(system),
        ...stations
          .filter((station) => station.systemId === systemId)
          .map((station) => Math.hypot(station.position.x - system.position.x, station.position.z - system.position.z)),
      );
      return { kind: 'system', systemId, center: system.position, radius: reach + 1.2 };
    },
  };
}
