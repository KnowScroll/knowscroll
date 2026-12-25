/** The planet drawn as one world, from orbit to the ground: built, charted, coloured and keyed for the driver. */
import { useEffect, useMemo } from 'react';
import type { CollectionLandmark } from '@knowscroll/client-core';
import { chartWorld } from '@knowscroll/scene-core';
import { paletteOf } from '../planet/planet-palette';
import { planPlanet } from '../planet/planet-plan';
import { useGlobeWorld } from '../planet/use-planet-world';
import type { SceneProps } from '../scene-parts';
import { looksById, looksOfState } from '../space/space-model';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import { landmarkPoints } from './landmark-points';
import type { VoyagePlanet } from './voyage-control';
import { labelPoints } from './world-texture';

/** A planet with nothing earned on it. */
const NO_LANDMARKS: readonly CollectionLandmark[] = [];

/** The planet the camera is at or going to, as the driver draws it: its world, what is charted and its palette. */
export function usePlanetSurface(
  session: UniverseMapSession,
  state: SceneProps['state'],
  index: SceneProps['index'],
  view: UniverseView,
  visitor: boolean,
  landmarksByPlanet: ReadonlyMap<string, readonly CollectionLandmark[]> | undefined,
  onRefused: ((planetId: string) => void) | undefined,
): VoyagePlanet | null {
  const looks = looksOfState(state);
  const planet = view.kind === 'planet' ? view.planet : undefined;
  const earned = (planet === undefined ? undefined : landmarksByPlanet?.get(planet.objectId)) ?? NO_LANDMARKS;
  const plan = useMemo(
    () => (planet ? planPlanet(planet, index.regions.get(planet.objectId) ?? [], looksById(looks)) : undefined),
    [planet, index, looks],
  );
  const globe = useGlobeWorld(session, plan?.spec);
  // The world cannot be drawn: say so once for this planet, as the old planet stage does, so the screen falls back to its list.
  const refusedId = globe.status === 'refused' ? planet?.objectId : undefined;
  useEffect(() => {
    if (refusedId !== undefined) onRefused?.(refusedId);
  }, [refusedId, onRefused]);
  return useMemo(() => {
    if (!planet || !plan || globe.status !== 'ready') return null;
    // A friend shares no regions: their planet wears every continent in colour, as the old globe drew it, so it neither
    // looks unreached nor shows which places they have. Nothing on it is named, so nothing is tappable either.
    const charted = visitor
      ? Array.from({ length: plan.spec.siteCount }, (_, site) => ({ objectId: `${planet.objectId}:${site}`, site }))
      : plan.sites;
    const chart = chartWorld(globe.world, charted);
    const names = new Map((index.regions.get(planet.objectId) ?? []).map((region) => [region.objectId, region.label]));
    const hueShift = plan.look?.hueShift ?? 0;
    // Everything the painted texture depends on: a new look (its type or hue) repaints the globe as a new chart does.
    const sites = charted.map((site) => `${site.objectId}:${String(site.site)}`).join(',');
    return {
      key: `${planet.objectId}|${plan.spec.type}|${String(hueShift)}|${sites}`,
      planetId: planet.objectId,
      world: globe.world,
      chart,
      palette: paletteOf(plan.spec.type, hueShift),
      labels: visitor ? [] : labelPoints(chart),
      names,
      // A friend's planet shows nothing they earned (a visit shares no regions and no landmarks).
      landmarks: visitor ? [] : landmarkPoints(earned, plan.spec, globe.world, chart),
    };
  }, [planet, plan, globe, index, visitor, earned]);
}
