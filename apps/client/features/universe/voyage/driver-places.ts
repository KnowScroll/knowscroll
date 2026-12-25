/**
 * Where everything the camera can look at stands this frame (planets, the groups' centres, the galaxies' stars), as the
 * chains of a flight read it (`voyage-chains.ts`).
 */
import * as THREE from 'three';
import type { BuiltSpace } from '../space/scene/build-scene';
import { planetPoint, starPoint, turnOf } from './galaxy/galaxy-data';
import { galaxyDistances, PLANET_RADIUS, SCALE_A } from './galaxy/galaxy-stops';
import { chainsOf } from './groups/group-view';
import type { VoyageTarget } from './ladder';
import type { ChainPlaces, GalaxyChains, GroupChains } from './voyage-chains';
import type { VoyageControl, VoyageGalaxies, VoyageGroups } from './voyage-control';
import { vec } from './voyage-view';

/** The whole universe as a target: what the outer layer is placed on, whichever of its stops the camera is at. */
export const UNIVERSE_TARGET: VoyageTarget = { stop: 'universe', systemId: null, planetId: null, regionId: null };

/** A place of a galaxy: the galaxy itself (its heart too), one of its stars or a planet of one. */
export const inGalaxyPlace = (galaxies: GalaxyChains | undefined, place: VoyageTarget | undefined): boolean =>
  place?.systemId !== undefined &&
  place.systemId !== null &&
  galaxies?.has(place.systemId) === true &&
  (place.stop === 'galaxy' || place.stop === 'star' || place.stop === 'planet');

/** The places of one screen's {@link VoyageControl}; `now` is the scene time of the frame, which moves a galaxy's stars. */
export function createDriverPlaces(control: VoyageControl, now: () => number) {
  /** The galaxies the chains were last made from, and the chains over them: by identity, so a frame makes none. */
  let galaxyChainsFor: VoyageGalaxies | null = null;
  let galaxyChainsMade: GalaxyChains | undefined;
  /** The groups the chains were last made from, and the chains: by identity, so a frame makes none. */
  let chainsSource: VoyageGroups | null = null;
  let chainsMade: GroupChains | undefined;

  const bodyAt = (space: BuiltSpace, planetId: string, into: THREE.Vector3) => {
    const body = space.script.planet(planetId);
    if (body === undefined) return undefined;
    return { id: planetId, position: body.object.getWorldPosition(into), radius: body.radius };
  };
  const chainPoint = new THREE.Vector3();
  const chainsFor = (groups: VoyageGroups | null | undefined): GroupChains | undefined => {
    if (groups === null || groups === undefined) return undefined;
    if (chainsSource !== groups || chainsMade === undefined) {
      chainsSource = groups;
      chainsMade = chainsOf(groups.index, groups.placement);
    }
    return chainsMade;
  };
  const groupPlaces = (): { groups?: GroupChains } => {
    const chains = chainsFor(control.placeGroups);
    return chains === undefined ? {} : { groups: chains };
  };
  /** Your galaxies as the chains read them: where each one's stars and their planets stand at this frame's time and turn. */
  const galaxiesOf = (): GalaxyChains | undefined => {
    const worlds = control.galaxyWorlds;
    if (worlds === null || worlds === undefined || worlds.worlds.length === 0) return undefined;
    if (galaxyChainsFor !== worlds || galaxyChainsMade === undefined) {
      galaxyChainsFor = worlds;
      const byId = new Map(worlds.worlds.map((world) => [world.systemId, world] as const));
      let measured: {
        readonly width: number;
        readonly height: number;
        readonly at: ReturnType<typeof galaxyDistances>;
      } | null = null;
      const motionOf = (id: string) => {
        const world = byId.get(id)!;
        return { turn: turnOf(world, now(), !control.reducedMotion), t: now() };
      };
      galaxyChainsMade = {
        has: (id) => byId.has(id),
        distances: (size) => {
          if (measured === null || measured.width !== size.width || measured.height !== size.height)
            measured = { width: size.width, height: size.height, at: galaxyDistances(SCALE_A, size) };
          return measured.at;
        },
        star: (id, topicId) => {
          const world = byId.get(id);
          return world === undefined ? undefined : starPoint(world, topicId, motionOf(id));
        },
        planet: (id, topicId, facetId) => {
          const world = byId.get(id);
          return world === undefined ? undefined : planetPoint(world, topicId, facetId, motionOf(id));
        },
        planetRadius: PLANET_RADIUS * SCALE_A.starScale,
      };
    }
    return galaxyChainsMade;
  };
  const galaxyPlaces = (): { galaxies?: GalaxyChains } => {
    const chains = galaxiesOf();
    return chains === undefined ? {} : { galaxies: chains };
  };
  const placesOf = (space: BuiltSpace): ChainPlaces => ({
    universeFocus: control.universeFocus,
    ...(control.wholeReach === undefined ? {} : { wholeReach: control.wholeReach }),
    systemFocus: control.systemFocus,
    planetAt: (planetId) => {
      const body = bodyAt(space, planetId, chainPoint);
      return body && { position: vec(body.position), radius: body.radius };
    },
    globeRoom: control.globeRoom ?? null,
    ...(control.web === true ? { web: true } : {}),
    ...groupPlaces(),
    ...galaxyPlaces(),
  });

  return {
    /** A planet of the scene, its position now written into `into`; undefined for one the scene does not hold. */
    bodyAt,
    galaxiesOf,
    /** What this frame's chains are made from. */
    placesOf,
  };
}
