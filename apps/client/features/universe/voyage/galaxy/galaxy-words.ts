/**
 * The words the header says inside a galaxy (#928; the gallery's `wordsAt`, over real data): the name, the mono line under it,
 * and where Back goes. Pure. Counts are of what the galaxy holds, never of what is left.
 */
import type { UniverseView } from '../../universe-layout';
import { countOf } from '../../universe-lists';
import type { UniverseIndex } from '../../universe-layout';

/** What the header writes at a place of a galaxy. */
export interface GalaxyWords {
  readonly title: string;
  readonly line: string;
  /** The name Back carries: where it goes. */
  readonly back: string;
}

/** The planets (topics) a system holds, as many as are in hand. */
const topicsOf = (index: UniverseIndex, systemId: string): number => index.planets.get(systemId)?.length ?? 0;

/**
 * The words at `view` when it is in one of `galaxies`; undefined for a view that is not (the header says what it always did).
 * `heart`: the person is at the black hole. `outside` is the name of what holds the galaxy: its cluster, or the universe.
 */
export function galaxyWords(
  view: UniverseView,
  galaxies: ReadonlySet<string>,
  heart: boolean,
  index: UniverseIndex,
  outside: string,
): GalaxyWords | undefined {
  if (view.kind === 'universe') return undefined;
  if (view.kind === 'system') {
    if (!galaxies.has(view.system.objectId)) return undefined;
    const name = view.system.label;
    return heart
      ? { title: `The heart of ${name}`, line: 'At the event horizon', back: name }
      : {
          title: name,
          line: `A galaxy · ${countOf(topicsOf(index, view.system.objectId), 'star')} turning round one black hole`,
          back: outside,
        };
  }
  const system = index.byId.get(view.planet.parentId);
  if (system === undefined || !galaxies.has(system.objectId)) return undefined;
  // A topic is a star of the galaxy; a facet of it (a region) is the star's planet.
  if (view.selectedRegion === undefined) {
    const facets = index.regions.get(view.planet.objectId)?.length ?? 0;
    return {
      title: view.planet.label,
      line: `A star in ${system.label} · ${facets === 0 ? 'no planets yet' : countOf(facets, 'planet')}`,
      back: system.label,
    };
  }
  return { title: view.selectedRegion.label, line: `A planet of ${view.planet.label}`, back: view.planet.label };
}
