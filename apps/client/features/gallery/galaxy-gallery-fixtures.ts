import type { HazeFamily, PlanetType } from '../universe/space/planet-genome';
import type { SpacePlanetDefinition, SpaceSystemDefinition } from '../universe/space/space-definition';
import { spiralPoint, STAR_PITCH } from '../universe/voyage/groups/group-layout';
import { galaxyShape, type GalaxyShape } from '../universe/voyage/galaxy/galaxy-shape';

/**
 * The developer gallery's galaxy (#928, session 1): Machine learning as it would be once it outgrew one star, in a
 * cluster with three ordinary stars beside it. Labelled sample data, never a person's universe and never product data:
 * no universe has a galaxy until the owner says yes to the promotion rule.
 */
export interface GalaxyFixture {
  readonly name: string;
  /** The black hole's question: a placeholder until the owner approves the catalogue's (#928). */
  readonly question: string;
  readonly shape: GalaxyShape;
  readonly clusterName: string;
  /** Where the galaxy stands in its cluster: the place its star always had. */
  readonly centre: { readonly x: number; readonly z: number };
  /** Its stars, in the order they formed (each was a topic, a planet of the old star). Their positions are not used. */
  readonly stars: readonly SpaceSystemDefinition[];
  /**
   * The star it was before it outgrew itself, for the moment of promotion: its planets are the galaxy's stars, one for
   * one, in the same order.
   */
  readonly before: SpaceSystemDefinition;
  /** The ordinary stars of the same cluster, where they stand. */
  readonly neighbours: readonly SpaceSystemDefinition[];
}

const PLANET_TYPES: readonly PlanetType[] = ['lush', 'ocean', 'gas', 'frozen', 'scorched', 'barren'];
/** Each planet's orbit, scene units (the layout's first three bands). */
const ORBITS = [1.5, 2.15, 2.8] as const;

function system(
  id: string,
  name: string,
  family: HazeFamily,
  planets: readonly string[],
  at: { readonly x: number; readonly z: number },
  seed: number,
): SpaceSystemDefinition {
  return {
    id,
    name,
    family,
    position: at,
    sunRadius: 0.74 + (seed % 3) * 0.04,
    planetRadius: 0.3,
    speed: 0.1,
    orbitFalloff: 0.8,
    planets: planets.map((planet, index): SpacePlanetDefinition => ({
      id: `${id}-p${index}`,
      name: planet,
      type: PLANET_TYPES[(seed + index * 2) % PLANET_TYPES.length]!,
      orbitRadius: ORBITS[index % ORBITS.length]!,
      startAngle: seed * 1.7 + index * 2.1,
      ...(index === 2 && seed % 2 === 0 ? { rings: true } : {}),
    })),
  };
}

const ORIGIN = { x: 0, z: 0 };
/** The galaxy's star was the second to form in its cluster. */
const GALAXY_ORDINAL = 1;

/** The stars Machine learning grows, in the order they form: each takes the next place along an arm. */
const GROWN_STARS: readonly SpaceSystemDefinition[] = [
  system('ml-training', 'Training', 'cobalt', ['Gradient descent', 'Backpropagation', 'Overfitting'], ORIGIN, 1),
  system('ml-efficiency', 'Efficiency', 'amber', ['Quantisation', 'Mixture of experts', 'Long inputs'], ORIGIN, 2),
  system('ml-attention', 'Attention', 'pink', ['Attention weights', 'Self-attention', 'Many heads'], ORIGIN, 3),
  system('ml-transformers', 'Transformers', 'violet', ['Embeddings', 'The encoder', 'Next words'], ORIGIN, 4),
  system('ml-rewards', 'Rewards', 'teal', ['Policies', 'Exploration', 'Credit'], ORIGIN, 5),
  system('ml-evaluation', 'Evaluation', 'coral', ['Benchmarks', 'Held-out data', 'Error bars'], ORIGIN, 6),
];

/** How many stars a sample galaxy may have, for the moment's clips (3, 4 and 6). */
export const STAR_COUNTS = [3, 4, 6] as const;
export type StarCount = (typeof STAR_COUNTS)[number];

/** The star the galaxy was: its planets are the topics that became stars, spread over the orbits a star keeps (1.5 to 3.15). */
function formerStar(name: string, topics: readonly SpaceSystemDefinition[]): SpaceSystemDefinition {
  const step = 1.65 / (Math.max(topics.length, 4) - 1);
  return {
    id: 'ml-before',
    name,
    family: 'violet',
    position: ORIGIN,
    sunRadius: 0.78,
    planetRadius: 0.3,
    speed: 0.1,
    orbitFalloff: 0.8,
    planets: topics.map((topic, index): SpacePlanetDefinition => ({
      id: `ml-before-p${index}`,
      name: topic.name,
      type: PLANET_TYPES[(index * 2 + 1) % PLANET_TYPES.length]!,
      orbitRadius: 1.5 + index * step,
      startAngle: 0.7 + index * 2.4,
      ...(index === 2 ? { rings: true } : {}),
    })),
  };
}

export function sampleGalaxy(starCount: StarCount = 4): GalaxyFixture {
  const name = 'Machine learning';
  const stars = GROWN_STARS.slice(0, starCount);
  return {
    name,
    question: 'Can a machine come to understand?',
    shape: galaxyShape(name, 0),
    clusterName: 'Minds and machines',
    centre: spiralPoint(GALAXY_ORDINAL, STAR_PITCH),
    stars,
    before: formerStar(name, stars),
    neighbours: [
      system('space', 'Space', 'teal', ['Black holes', 'Stars', 'Exoplanets'], spiralPoint(0, STAR_PITCH), 5),
      system('earth', 'Earth', 'coral', ['Seasons', 'Tides', 'Greenhouse effect'], spiralPoint(2, STAR_PITCH), 6),
      system('history', 'History', 'amber', ['Industrial revolution'], spiralPoint(3, STAR_PITCH), 7),
    ],
  };
}
