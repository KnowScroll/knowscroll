/**
 * A person's galaxies as the Universe draws them (#928): the real data (a subject's system, its topics and their facets)
 * made into what `galaxy-scene.ts` draws and what the camera's chains stand on. Pure and three-free.
 *
 * A system the groups read names as a galaxy keeps its place on the map. Its topics (the planets it had) are the galaxy's
 * stars, in the order they formed; each star's planets are the topic's facets (its regions), in the order they formed. The order
 * is the id's: ids are time-ordered, so a topic or a facet that forms later is last and takes the next slot, and none that
 * was placed ever moves (`starSlot` is a function of the ordinal alone).
 *
 * Nothing here is stored or written: the same read gives the same galaxy on every device.
 */
import { seededRandom } from '../../space/paint';
import type { HazeFamily, PlanetType } from '../../space/planet-genome';
import type { SpacePlanetDefinition, SpaceSystemDefinition } from '../../space/space-definition';
import type { SpaceAnchor } from '../../space/space-surface';
import type { VoyageTarget } from '../ladder';
import type { Vec3 } from '../../space/camera-rig';
import { GALAXY_TURN_RATE, galaxyShape, starSlot } from './galaxy-shape';
import { leanFor, placeOnGalaxy, planetOnDisc, SCALE_A, type GalaxyScale } from './galaxy-stops';
import type { GalaxySubject } from './galaxy-scene';

/** A star of a galaxy: a topic, with the facets that are its planets. */
export interface GalaxyStar {
  readonly topicId: string;
  /** Its facets' ids, in the order they formed (the order of its definition's planets). */
  readonly facetIds: readonly string[];
}

/** One galaxy of the person: what is drawn, and which topic and facet each star and planet is. */
export interface GalaxyWorldData {
  readonly systemId: string;
  readonly subject: GalaxySubject;
  /** The stars, by ordinal. */
  readonly stars: readonly GalaxyStar[];
  /**
   * The star the galaxy was: its system with its planets (the topics) in the order they formed, so planet `n` becomes star `n`.
   * Data only: the layer builds it only while the moment of promotion plays (`GalaxySubject.before`).
   */
  readonly former: SpaceSystemDefinition;
}

/** The haze a topic's star wears, from the look its planet had. */
const FAMILY_OF_TYPE: Readonly<Record<PlanetType, HazeFamily>> = {
  lush: 'teal',
  ocean: 'cobalt',
  frozen: 'violet',
  scorched: 'coral',
  barren: 'amber',
  gas: 'pink',
};
const FACET_TYPES: readonly PlanetType[] = ['lush', 'ocean', 'gas', 'frozen', 'scorched', 'barren'];
/** A facet's orbit round its star, scene units (the layout's first three bands), and the angle between neighbours. */
const ORBITS = [1.5, 2.15, 2.8] as const;
const GOLDEN_STEP = 2.4;

const byFormed = <T extends { readonly objectId: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => (a.objectId < b.objectId ? -1 : a.objectId > b.objectId ? 1 : 0));

/** A topic as a star: its sun and its facets as the planets round it. */
function starOf(
  topic: SpacePlanetDefinition,
  facets: readonly { readonly objectId: string; readonly label: string }[],
): SpaceSystemDefinition {
  const random = seededRandom(`galaxy-star:${topic.id}`);
  return {
    id: topic.id,
    name: topic.name,
    family: FAMILY_OF_TYPE[topic.type],
    position: { x: 0, z: 0 },
    sunRadius: 0.7 + random() * 0.14,
    planetRadius: 0.3,
    speed: 0.1,
    orbitFalloff: 0.8,
    ...(topic.calm === true ? { calm: true } : {}),
    planets: facets.map((facet, index): SpacePlanetDefinition => ({
      id: facet.objectId,
      name: facet.label,
      type: FACET_TYPES[Math.floor(seededRandom(`galaxy-facet:${facet.objectId}`)() * FACET_TYPES.length)]!,
      orbitRadius: ORBITS[index % ORBITS.length]!,
      startAngle: index * GOLDEN_STEP,
    })),
  };
}

/**
 * The galaxy of `system` (the map's definition of it: its planets are the topics): `among` is the galaxy's place among the
 * person's, in the order they formed (it turns and tips the disc), and `centre` where the system stands on the ground.
 */
export function galaxyWorldOf(
  system: SpaceSystemDefinition,
  facetsOf: ReadonlyMap<string, readonly { readonly objectId: string; readonly label: string }[]>,
  among: number,
  centre: { readonly x: number; readonly z: number },
  scale: GalaxyScale = SCALE_A,
): GalaxyWorldData {
  const topics = [...system.planets].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const stars = topics.map((topic) => starOf(topic, byFormed(facetsOf.get(topic.id) ?? [])));
  return {
    systemId: system.id,
    subject: { name: system.name, shape: galaxyShape(system.name, among), scale, centre, stars },
    former: { ...system, position: { x: 0, z: 0 }, planets: topics },
    stars: stars.map((star) => ({ topicId: star.id, facetIds: star.planets.map((planet) => planet.id) })),
  };
}

/** How the camera's chains and the layer read a galaxy at one moment: how far it has turned. */
export interface GalaxyMotion {
  /** How far the galaxy has turned about its axis, radians. */
  readonly turn: number;
  /** Scene time, seconds: the planets go round their suns by it. */
  readonly t: number;
}

/** How far a galaxy has turned by scene time `t`: where its shape starts, and a slow turn of its own (none under reduced motion). */
export const turnOf = (world: GalaxyWorldData, t: number, motion: boolean): number =>
  world.subject.shape.phase + (motion ? GALAXY_TURN_RATE * t : 0);

/** Where the star of `topicId` stands in the world, for a galaxy at `pose`; undefined for a topic it does not hold. */
export function starPoint(world: GalaxyWorldData, topicId: string, pose: GalaxyMotion): Vec3 | undefined {
  const ordinal = world.stars.findIndex((star) => star.topicId === topicId);
  if (ordinal < 0) return undefined;
  return placeOnGalaxy(starSlot(ordinal, world.subject.shape), poseOf(world, pose));
}

/** Where the planet `facetId` of that star stands in the world; undefined for one it does not hold. */
export function planetPoint(
  world: GalaxyWorldData,
  topicId: string,
  facetId: string,
  pose: GalaxyMotion,
): Vec3 | undefined {
  const ordinal = world.stars.findIndex((star) => star.topicId === topicId);
  const index = world.stars[ordinal]?.facetIds.indexOf(facetId) ?? -1;
  if (ordinal < 0 || index < 0) return undefined;
  const { shape, stars, scale } = world.subject;
  return placeOnGalaxy(
    planetOnDisc(starSlot(ordinal, shape), stars[ordinal]!, index, pose.t, scale),
    poseOf(world, pose),
  );
}

const poseOf = (world: GalaxyWorldData, pose: GalaxyMotion) => ({
  centre: [world.subject.centre.x, 0, world.subject.centre.z] as const,
  radius: world.subject.scale.radius,
  lean: leanFor(world.subject.shape.tilt),
  turn: pose.turn,
});

/**
 * A string that is the same for the same galaxy as drawn and differs when anything drawn of it changes (a topic, a facet, a
 * name, its place): the layer builds it again only then.
 */
export function galaxyKey(world: GalaxyWorldData): string {
  const { name, centre, stars } = world.subject;
  return [
    world.systemId,
    name,
    centre.x.toFixed(3),
    centre.z.toFixed(3),
    ...stars.map(
      (star) =>
        `${star.id}:${star.name}:${star.calm === true ? 1 : 0}:${star.planets.map((p) => `${p.id}.${p.name}`).join(',')}`,
    ),
  ].join('|');
}

/**
 * Whether a place the galaxy layer drew is named (and a button) at `target`: at the galaxy the stars (its topics), at one of
 * them the planets (its facets) of that star alone. Nothing else of a galaxy is named from another stop of it; the layer's
 * anchors carry their star's id as `systemId` for a planet, and the galaxy's for a star.
 */
export function galaxyAnchorNamed(
  anchor: SpaceAnchor,
  target: Pick<VoyageTarget, 'stop' | 'systemId' | 'planetId' | 'heart'>,
): boolean {
  // At the heart the camera is a hole's width from the middle: the stars stand thousands of points off the screen, and a button
  // there would be reached only by a focus that scrolls the whole stage. So nothing is named at the heart. The scene's own anchor
  // of the galaxy's system (the layer draws the galaxy, and its button is the black hole's) is no star.
  if (target.stop === 'galaxy')
    return (
      target.heart !== true &&
      anchor.kind === 'system' &&
      anchor.systemId === target.systemId &&
      anchor.id !== target.systemId
    );
  if (target.stop === 'star' && target.planetId !== null)
    return anchor.kind === 'planet' && anchor.systemId === target.planetId;
  return false;
}

/**
 * The real galaxies of a map, for the camera and the layer: `galaxyIds` are the systems the groups read names (in the order
 * they formed, which turns and tips each disc), `systems` the map's definitions, and `facetsOf` each topic's regions. A galaxy
 * whose system the map does not draw yet is left out, and so is one outside `known` (the groups read's galaxies that are also its
 * stars: the ones the ladder flies as galaxies), though it still counts in the numbering, so no disc changes shape when a galaxy
 * joins later. The key is the same for the same galaxies as drawn.
 */
export function galaxyWorldsOf(
  galaxyIds: readonly string[],
  systems: readonly SpaceSystemDefinition[],
  facetsOf: ReadonlyMap<string, readonly { readonly objectId: string; readonly label: string }[]>,
  known?: ReadonlySet<string>,
): { readonly key: string; readonly worlds: readonly GalaxyWorldData[] } {
  const byId = new Map(systems.map((system) => [system.id, system] as const));
  const worlds = galaxyIds.flatMap((id, among) => {
    const system = known === undefined || known.has(id) ? byId.get(id) : undefined;
    return system === undefined ? [] : [galaxyWorldOf(system, facetsOf, among, system.position)];
  });
  return { key: worlds.map(galaxyKey).join('||'), worlds };
}
