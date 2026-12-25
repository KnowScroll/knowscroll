/** The planet's two maps over the stage (Round 7.3): when they are offered and open, the way through them, their screens. */
import { useCallback, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import { looksById } from '../space/space-model';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';
import { PlanetMapScreen } from '../voyage/maps/planet-map-screen';
import { RegionMapScreen } from '../voyage/maps/region-map-screen';

/** A planet with no formed region: one list, so a map's props stay the same between renders. */
const NO_REGIONS: readonly SceneDescriptor[] = [];

export function usePlanetMaps({
  session,
  state,
  index,
  view,
  looks,
  own,
  simple,
  surface,
}: {
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly index: UniverseIndex;
  readonly view: UniverseView;
  readonly looks: readonly SceneLook[] | undefined;
  readonly own: boolean;
  readonly simple: boolean;
  /** The screen's own box, where the chip that opened a map is looked for. */
  readonly surface: RefObject<ComponentRef<typeof View> | null>;
}) {
  // The new look's maps of the planet (Round 7.3): only on the person's own landed planet, with 3D drawn.
  const trialMaps = own && !simple;
  const mapPlanet = trialMaps && view.kind === 'planet' && view.landed ? view.planet : undefined;
  const mapRegions = useFormedRegions(index, mapPlanet?.objectId);
  // A map opens only for a planet with a formed region to show: none, and there is nothing to map (D-109).
  const mapOffered = mapPlanet !== undefined && mapRegions.length > 0;
  const regionOfMap =
    mapPlanet && state.overlay === 'place' && view.kind === 'planet' ? view.selectedRegion : undefined;
  const mapOpen = mapPlanet !== undefined && (state.overlay === 'planet-map' || regionOfMap !== undefined);
  const mapLooks = useMemo(() => looksById(looks), [looks]);
  const openMap = useCallback(() => session.showOverlay('planet-map'), [session]);
  // Simple drawing has no planet's map: one open when the tab turns Simple closes.
  useEffect(() => {
    if (simple && state.overlay === 'planet-map') session.showOverlay(null);
  }, [simple, state.overlay, session]);
  const backOfMap = useCallback(() => void session.back(), [session]);
  const chooseRegion = useCallback((regionId: string) => void session.focus(regionId), [session]);
  const sessionLive = useCallback(() => session.getState().read.active, [session]);
  // Closing the planet's map leaves the keyboard on the chip that opened it. (The region's map restores focus itself.)
  const closedMap = useRef(false);
  useEffect(() => {
    const was = closedMap.current;
    closedMap.current = state.overlay === 'planet-map';
    if (Platform.OS !== 'web' || !was || state.overlay === 'planet-map' || mapOpen) return;
    const frame = requestAnimationFrame(() =>
      (surface.current as unknown as HTMLElement | null)
        ?.querySelector<HTMLElement>('[data-testid="universe-map-open"]')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [state.overlay, mapOpen, surface]);
  const mapScreens =
    mapOpen && mapPlanet ? (
      <View style={StyleSheet.absoluteFill} testID="universe-maps">
        {regionOfMap ? (
          <RegionMapScreen
            session={session}
            planet={mapPlanet}
            regions={mapRegions}
            looks={mapLooks}
            region={regionOfMap}
            hereId={state.youWereHere}
            preview={state.regionPreview}
            cameFromMap={state.mapBehind === true}
            onBack={backOfMap}
            onRefreshPreview={session.refreshRegionPreview}
            onOpen={session.openRegion}
            restoreFocusTo="universe-map-open"
            isLive={sessionLive}
          />
        ) : (
          <PlanetMapScreen
            session={session}
            planet={mapPlanet}
            systemLabel={index.byId.get(mapPlanet.parentId)?.label}
            regions={mapRegions}
            looks={mapLooks}
            hereId={state.youWereHere}
            onBack={backOfMap}
            onChooseRegion={chooseRegion}
          />
        )}
      </View>
    ) : null;
  return { mapOffered, mapOpen, openMap, mapScreens };
}

/** The formed regions of a planet, the same list between renders until the index changes. */
function useFormedRegions(index: UniverseIndex, planetId: string | undefined): readonly SceneDescriptor[] {
  return useMemo(
    () => (planetId === undefined ? NO_REGIONS : (index.regions.get(planetId) ?? NO_REGIONS)),
    [index, planetId],
  );
}
