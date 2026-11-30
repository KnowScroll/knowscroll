import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { UniverseSceneState } from '@knowscroll/client-core';
import type { Stop } from '../ladder';
import { birthOf, type Bodies } from './birth-hold';
import { createBirthHolder, type BirthHolder } from './birth-holder';
import { SkyBirthContext, type SkyBirthState } from './sky-birth';

/** Where the camera is, as a birth's place on screen needs it. */
interface Place {
  readonly stop: Stop;
  readonly systemId: string | null;
}

/**
 * Whether the birth of `fact` can be seen from `place` with what the stage holds: a new star at the whole universe, where
 * every star is framed; a planet alone there or at its own star. Anything else is the card.
 */
export function canPlayAt(fact: FormationPresentationFact, holds: (id: string) => boolean, place: Place): boolean {
  const birth = birthOf(fact);
  if (birth === null) return false;
  if (birth.kind === 'star') return place.stop === 'universe' && birth.systemId !== null && holds(birth.systemId);
  const star = fact.targets.find((target) => target.objectId === birth.planetId)?.parentId;
  return holds(birth.planetId) && (place.stop === 'universe' || (place.stop === 'star' && place.systemId === star));
}

/**
 * The places of the map as the person's universe holds them: every star (the sky's on a large map, where the geography
 * holds the loaded stars only), and the planets of the stars whose planets are read. Null while the map is being read.
 */
export function bodiesOf(
  geography: UniverseSceneState['geography'],
  sky: UniverseSceneState['sky'],
  loadedSystemIds: UniverseSceneState['loadedSystemIds'],
): Bodies | null {
  if (geography === undefined) return null;
  const own = geography.objects.filter((object) => object.kind === 'system').map((object) => object.id);
  const stars = sky === undefined ? own : sky.systems.map((system) => system.descriptor.objectId);
  const planets = geography.objects
    .filter((object) => object.kind === 'planet')
    .map((object) => ({ id: object.id, star: object.parent.id }));
  return { stars, planets, loaded: new Set(sky === undefined ? own : (loadedSystemIds ?? [])) };
}

const NOTHING = (): (() => void) => () => undefined;

/**
 * The stage's hold on new places for a birth in the sky: null where no story is told there (no {@link SkyBirthContext}:
 * the switch off, Simple drawing, reduced motion, a friend's Universe). The holder is told what the scene holds on each
 * render, before the driver's next frame, and the screen's store asks it whether a story can be played.
 */
export function useBirthHold(read: UniverseSceneState, place: Place, holding: boolean): BirthHolder | null {
  const skyBirth = useContext(SkyBirthContext);
  const [holder] = useState(createBirthHolder);
  const idle = useRef<SkyBirthState | null>(null);
  const state = useSyncExternalStore(
    skyBirth?.subscribe ?? NOTHING,
    () => skyBirth?.getState() ?? idle.current,
    () => skyBirth?.getState() ?? idle.current,
  );
  const bodies = useMemo(
    () => bodiesOf(read.geography, read.sky, read.loadedSystemIds),
    [read.geography, read.sky, read.loadedSystemIds],
  );
  const fact = state?.formation.fact;
  const mode = fact === undefined || skyBirth === null ? null : skyBirth.modeOf(fact.transitionId);
  useLayoutEffect(() => {
    if (skyBirth === null || state === null) return;
    holder.sync({
      bodies,
      holding,
      status: state.formation.status,
      mode,
      play: state.play,
    });
  });
  const where = useRef(place);
  useLayoutEffect(() => {
    where.current = place;
  });
  useEffect(() => {
    if (skyBirth === null) return;
    skyBirth.setStage({ canPlay: (candidate) => holding && canPlayAt(candidate, holder.holds, where.current) });
    return () => skyBirth.setStage(null);
  }, [skyBirth, holder, holding]);
  return skyBirth === null ? null : holder;
}
