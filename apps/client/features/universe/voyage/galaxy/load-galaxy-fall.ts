import { createElement, useEffect, useState, type ComponentProps, type ReactElement } from 'react';
import { fetchGalaxyFallStage } from './fetch-galaxy-fall';
import type { GalaxyFallDoor } from './galaxy-fall-door';
import type { GalaxyFallStage } from './galaxy-fall-stage';

/** What says whether a fall can be played on this stage at all, and where the camera is. */
export interface FallNeed {
  /** The screen's door: none in a friend's Universe, the old look, a phone's own app and the gallery. */
  readonly door: GalaxyFallDoor | null;
  /** The person's own Universe in the new look (`momentOwn`). */
  readonly own: boolean;
  /** How many galaxies the stage has to draw. */
  readonly galaxies: number;
  /** The galaxy whose black hole the camera is at (`galaxyAtHeart`), or null. */
  readonly visit: string | null;
}

/**
 * The fall's stage, fetched on demand, so it is no part of any page's first download: null until the person's own Universe
 * has a galaxy to draw and the code has arrived, which is long before the black hole's card, and kept from then on. With
 * Simple drawing there is no stage at all, so nothing asks. Where it does not arrive (offline, or a page older than the last
 * deploy) the Universe stays as it is, the card offers no "Fall in" (nobody answers at the door), and it is asked for again
 * at the next `visit` to a black hole. Expo's loader forgets a request that failed and keeps one that succeeded.
 */
export function useGalaxyFallStage({ door, own, galaxies, visit }: FallNeed): typeof GalaxyFallStage | null {
  const [stage, setStage] = useState<{ readonly Stage: typeof GalaxyFallStage } | null>(null);
  const wanted = stage === null && door !== null && own && galaxies > 0;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    void fetchGalaxyFallStage().then(
      (Stage) => {
        if (!gone) setStage({ Stage });
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [wanted, visit]);
  return stage?.Stage ?? null;
}

/**
 * `GalaxyFallStage` as the voyage stage mounts it: nothing until its code is here. `own` is the person's own Universe in the
 * new look (`momentOwn`). `createElement`, because the component is the one module export, handed over late.
 */
export function GalaxyFallStageOnDemand({
  own,
  ...props
}: ComponentProps<typeof GalaxyFallStage> & { readonly own: boolean }): ReactElement | null {
  const stage = useGalaxyFallStage({ door: props.door, own, galaxies: props.worlds.length, visit: props.at });
  return stage === null ? null : createElement(stage, props);
}
