/** Which drawing the tab shows: 3D, or the plain lists because they were chosen, 3D failed, or one planet cannot be drawn. */
import { useCallback, useMemo, useState } from 'react';
import type { SceneDescriptor, SceneLook } from '@knowscroll/scene-core';
import { paletteOf } from '../planet/planet-palette';
import { planPlanet } from '../planet/planet-plan';
import { lowMemoryDevice } from '../space/low-memory-device';
import { looksById } from '../space/space-model';
import type { SpaceFailure } from '../space/space-surface';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';
import { useContextReturn } from '../use-context-return';

/** What could not be drawn in 3D, for this mount of the screen. */
export function useDrawingFailures() {
  const [refusedPlanetId, setRefusedPlanetId] = useState<string | null>(null);
  // Why 3D cannot be drawn, if it cannot: the tab is then the Simple lists, by itself (D-111).
  const [unavailable, setUnavailable] = useState<SpaceFailure | null>(() => (lowMemoryDevice() ? 'low-memory' : null));
  return { refusedPlanetId, setRefusedPlanetId, unavailable, setUnavailable };
}

export function useDrawing({
  failures: { refusedPlanetId, unavailable, setUnavailable },
  session,
  state,
  view,
  index,
  looks,
}: {
  readonly failures: ReturnType<typeof useDrawingFailures>;
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
  readonly view: UniverseView;
  readonly index: UniverseIndex;
  readonly looks: readonly SceneLook[] | undefined;
}) {
  // A planet in view: what its globe and map are drawn from, which also gives the plain list its order.
  const planet = view.kind === 'planet' ? view.planet : undefined;
  const { palette } = usePlanetPlan(planet, index, looks);
  // The whole tab is the two plain lists: by the setting, because 3D failed, or for one planet whose world cannot be drawn.
  const simpleDrawing = state.detail === 'low' || unavailable !== null;
  // A dropped context is not the person's choice: the lists stand in while 3D is tried again, and the "Simple view" switch
  // keeps saying only what they chose (#932). Every other reason (no WebGL, low memory) still shows it on.
  const drawingLost = unavailable === 'context-lost';
  const simpleOn = state.detail === 'low' || (unavailable !== null && !drawingLost);
  useContextReturn(
    drawingLost && state.detail !== 'low',
    useCallback(() => setUnavailable((current) => (current === 'context-lost' ? null : current)), [setUnavailable]),
  );
  const simple = simpleDrawing || (view.kind === 'planet' && refusedPlanetId === view.planet.objectId);
  const turnSimple = (on: boolean) => {
    if (!on) setUnavailable(null);
    session.setSimple(on);
  };
  return { palette, simpleDrawing, simpleOn, simple, turnSimple };
}

/** What a planet in view is drawn from, and its colours; worked out again only when the planet or the reads change. */
function usePlanetPlan(
  planet: SceneDescriptor | undefined,
  index: UniverseIndex,
  looks: readonly SceneLook[] | undefined,
) {
  const plan = useMemo(
    () => (planet ? planPlanet(planet, index.regions.get(planet.objectId) ?? [], looksById(looks)) : undefined),
    [planet, index, looks],
  );
  const palette = useMemo(() => (plan ? paletteOf(plan.spec.type, plan.look?.hueShift ?? 0) : undefined), [plan]);
  return { plan, palette };
}
