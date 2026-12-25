/** Which of the sky's places a stop names: what gets a name and a button, and what the ship may reach. */
import type { SpaceAnchor } from '../space/space-surface';
import type { BirthHolder } from './birth/birth-holder';
import { galaxyAnchorNamed } from './galaxy/galaxy-data';
import { STOPS, type Stop, type VoyageTarget } from './ladder';

/**
 * The anchors of the star you are at, and dust: below the whole universe only that star is drawn, and the other stars'
 * bodies are hidden, but their anchors are still reported (a hidden parent leaves a child's own `visible` set).
 */
export const ownAt =
  (stop: Stop, systemId: string | null) =>
  (anchor: SpaceAnchor): boolean =>
    atWholeUniverse(stop) || anchor.kind === 'dust' || anchor.systemId === systemId;

/**
 * The stops where every star of the sky is drawn and the person is not at one: the whole universe, and (#871) the cluster
 * and the supercluster that take its place for an account with groups. Search rings every star there, and a cluster names its
 * stars as the universe stop did.
 */
const atWholeUniverse = (stop: Stop): boolean => stop === 'universe' || stop === 'cluster' || stop === 'supercluster';

/**
 * What a stop names: its kinds of place, of the star you are at. Inside a galaxy (#928) the places are the galaxy layer's own:
 * at the galaxy its stars, at one of its stars that star's planets (`galaxyAnchorNamed`), and the rooms beside the galaxy.
 */
export const namedAt = (
  target: Pick<VoyageTarget, 'stop' | 'systemId' | 'planetId' | 'heart'>,
  galaxies: ReadonlySet<string> | null,
  birth: BirthHolder | null,
) => {
  const { stop, systemId } = target;
  const own = ownAt(stop, systemId);
  const inGalaxy =
    galaxies !== null &&
    systemId !== null &&
    galaxies.has(systemId) &&
    (stop === 'galaxy' || stop === 'star' || stop === 'planet');
  return (anchor: SpaceAnchor): boolean => {
    if (!STOPS[stop].names.includes(anchor.kind) || birth?.unnamed(anchor.id) === true) return false;
    if (!inGalaxy) return own(anchor);
    return anchor.kind === 'station' ? stop === 'galaxy' && own(anchor) : galaxyAnchorNamed(anchor, target);
  };
};
