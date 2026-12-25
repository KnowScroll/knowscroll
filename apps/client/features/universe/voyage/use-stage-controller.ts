/**
 * The stage's one controller, made at the first render, told every render's inputs and disposed with the stage; and the
 * place a finger is on, with the names already faded in.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FadedNames } from './name-fade';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/** Makes and keeps the controller, and lights the place a finger, a mouse or the keyboard is on. */
export function useStageController(inputs: VoyageInputs, flying: boolean) {
  const [controller] = useState(() => createVoyageController(inputs));
  // The place a finger, a mouse or the keyboard is on: lit in the sky and its name brought forward. Cleared when a flight
  // starts, as the finger has done its work.
  const [lit, setLit] = useState<string | null>(null);
  // The region names already faded in during this visit to a planet: a name the placer drops and draws again is not faded again.
  const visitedPlanet = inputs.target.planetId;
  const [visit, setVisit] = useState<{ readonly planet: string | null; readonly names: FadedNames }>(() => ({
    planet: visitedPlanet,
    names: new Set<string>(),
  }));
  if (visit.planet !== visitedPlanet) setVisit({ planet: visitedPlanet, names: new Set<string>() });
  const fadedNames = visit.names;
  const litNow = useRef<string | null>(null);
  const light = useCallback(
    (id: string, on: boolean) => {
      const next = on ? id : litNow.current === id ? null : litNow.current;
      if (next === litNow.current) return;
      litNow.current = next;
      setLit(next);
      controller.setLit(next);
    },
    [controller],
  );
  useEffect(() => {
    if (!flying || litNow.current === null) return;
    litNow.current = null;
    setLit(null);
    controller.setLit(null);
  }, [flying, controller]);
  // Before `SpaceView`'s own effects: under reduced motion it redraws its one still frame there, and that frame must
  // already see where you are now.
  useLayoutEffect(() => controller.sync(inputs));
  useEffect(() => () => controller.dispose(), [controller]);
  return { controller, lit, light, fadedNames };
}
