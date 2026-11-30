import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { SpaceDefinition } from '../../space/space-definition';
import type { Stop } from '../ladder';
import { birthOf } from './birth-hold';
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

const NOTHING = (): (() => void) => () => undefined;

/**
 * The stage's hold on new places for a birth in the sky: null where no story is told there (no {@link SkyBirthContext}:
 * the switch off, Simple drawing, reduced motion, a friend's Universe). The holder is told what the scene holds on each
 * render, before the driver's next frame, and the screen's store asks it whether a story can be played.
 */
export function useBirthHold(definition: SpaceDefinition, place: Place, holding: boolean): BirthHolder | null {
  const skyBirth = useContext(SkyBirthContext);
  const [holder] = useState(createBirthHolder);
  const idle = useRef<SkyBirthState | null>(null);
  const state = useSyncExternalStore(
    skyBirth?.subscribe ?? NOTHING,
    () => skyBirth?.getState() ?? idle.current,
    () => skyBirth?.getState() ?? idle.current,
  );
  const bodies = useMemo(() => {
    const stars = new Set(definition.systems.map((system) => system.id));
    const ids = definition.systems.flatMap((system) => [system.id, ...system.planets.map((planet) => planet.id)]);
    return { ids, stars };
  }, [definition]);
  const fact = state?.formation.fact;
  const mode = fact === undefined || skyBirth === null ? null : skyBirth.modeOf(fact.transitionId);
  useLayoutEffect(() => {
    if (skyBirth === null || state === null) return;
    holder.sync({
      ids: bodies.ids,
      stars: bodies.stars,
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
