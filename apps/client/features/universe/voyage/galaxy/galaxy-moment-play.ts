import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { orbitSpeedOf, type SpaceSystemDefinition } from '../../space/space-definition';
import {
  CAPTION_HOLD,
  createMomentState,
  momentAt,
  momentSeconds,
  MOMENT_TAIL,
  planMoment,
  REDUCED_HOLD,
  type MomentPlan,
  type MomentState,
} from './galaxy-moment';
import { starSlot, type GalaxyShape } from './galaxy-shape';
import type { GalaxyScale } from './galaxy-stops';

/** The moment begins this long after the page opens, so the star is seen first. */
export const MOMENT_LEAD = 0.5;
/** A replay begins this long after it is asked for. */
const REPLAY_LEAD = 0.3;

/** How a played moment ended, as the person's "shown" mark says it (`galaxy-moment.v1`): to its end, or cut short by a skip. */
export type MomentEnding = 'shown' | 'skipped';

/** The moment of promotion, played on a galaxy page: when it began, whether it was skipped, and its state this frame. */
export interface GalaxyMoment {
  readonly plan: MomentPlan;
  /**
   * The moment's state at scene time `t`, or undefined once it and its caption are over. It is the same object every
   * time, filled in place (`momentAt`): a frame allocates nothing.
   */
  readonly at: (t: number) => MomentState | undefined;
  /** The state of the frame last asked for: what the screen over the canvas shows. */
  readonly last: () => MomentState | undefined;
  /**
   * This frame is a cut: a skip or a replay has just moved the camera in one step. The deep field must not read that jump
   * as speed (it would streak), so the frame is drawn as if no time had passed.
   */
  readonly cut: () => boolean;
  /** Goes to the end: the galaxy is there already, so nothing is cancelled. Ignored once it has ended. */
  readonly skip: () => void;
  /** Plays it again from the star. */
  readonly replay: () => void;
  /** Under reduced motion, which of its stills shows (0 the star, 1 the galaxy, 2 the galaxy with its caption gone). */
  readonly still: number;
}

/**
 * Plays the moment on a galaxy page whose clock opened at `openedAt`. It owns when the moment began and when it was
 * skipped; the page asks it for each frame's state and draws that. Under reduced motion there is no clock: one still
 * of the star with its caption, then (after the star's "shown" time, or at once on a skip) one of the galaxy.
 * `skipAfter`: a tap that is made this many seconds in, for clips. `onEnd`: told once, the first frame the galaxy is
 * there, how the moment ended; a replay may tell it again.
 *
 * `before` is the star the galaxy was: its planets are the galaxy's stars, one for one, in the order they formed.
 * Null when `play` is false.
 */
export function useGalaxyMoment({
  play,
  before,
  shape,
  scale,
  reducedMotion,
  openedAt,
  skipAfter = null,
  onEnd,
}: {
  readonly play: boolean;
  readonly before: SpaceSystemDefinition;
  readonly shape: GalaxyShape;
  readonly scale: GalaxyScale;
  readonly reducedMotion: boolean;
  readonly openedAt: number;
  readonly skipAfter?: number | null;
  readonly onEnd?: (ending: MomentEnding) => void;
}): GalaxyMoment | null {
  const plan = useMemo(
    () =>
      play
        ? planMoment({
            reducedMotion,
            radius: scale.radius,
            planets: before.planets.map((planet) => ({
              radius: planet.orbitRadius,
              startAngle: planet.startAngle,
              speed: orbitSpeedOf(before, planet.orbitRadius),
            })),
            slots: before.planets.map((_, ordinal) => starSlot(ordinal, shape)),
          })
        : null,
    [play, reducedMotion, scale, before, shape],
  );
  const state = useMemo(() => createMomentState(before.planets.length), [before]);
  const startedAt = useRef(openedAt + MOMENT_LEAD);
  const skippedAt = useRef<number | null>(skipAfter === null ? null : openedAt + MOMENT_LEAD + skipAfter);
  const sceneNow = useRef(openedAt);
  const live = useRef<MomentState | undefined>(undefined);
  const [still, setStill] = useState(0);
  /** The star has been drawn once: the reduced-motion timer runs from then, not from the page opening. */
  const [drawn, setDrawn] = useState(false);
  const drawnOnce = useRef(false);
  /** A skip or a replay has been asked for and the next frame is its cut. */
  const cutNext = useRef(false);
  const cutNow = useRef(false);
  /** `onEnd` has been told for this run; and under reduced motion, whether the person moved on from the star's still. */
  const told = useRef(false);
  const movedOn = useRef(false);
  const ending = useRef(onEnd);
  useEffect(() => {
    ending.current = onEnd;
  });

  const at = useCallback(
    (t: number): MomentState | undefined => {
      if (plan === null) return undefined;
      // The cut is the first frame at or after a skip: one asked for by hand, or by the address at its own time.
      const autoCut = skippedAt.current !== null && sceneNow.current < skippedAt.current && t >= skippedAt.current;
      cutNow.current = cutNext.current || autoCut;
      cutNext.current = false;
      sceneNow.current = t;
      if (!drawnOnce.current) {
        drawnOnce.current = true;
        setDrawn(true);
      }
      const seconds = plan.reducedMotion
        ? [0, plan.seconds, plan.seconds + MOMENT_TAIL][still]!
        : momentSeconds(plan, startedAt.current, t, skippedAt.current);
      live.current = seconds > plan.seconds + MOMENT_TAIL ? undefined : momentAt(plan, seconds, t, state);
      if (live.current?.done === true && !told.current) {
        told.current = true;
        // Skipped when a skip came before the end: by hand, or by the address's own tap.
        const skipped = plan.reducedMotion
          ? movedOn.current
          : skippedAt.current !== null && skippedAt.current - startedAt.current < plan.seconds;
        ending.current?.(skipped ? 'skipped' : 'shown');
      }
      return live.current;
    },
    [plan, state, still],
  );
  const last = useCallback(() => live.current, []);
  const cut = useCallback(() => cutNow.current, []);

  const skip = useCallback(() => {
    if (live.current?.done !== false) return;
    if (plan?.reducedMotion === true) {
      movedOn.current = true;
      setStill(1);
    } else skippedAt.current = sceneNow.current;
    cutNext.current = true;
  }, [plan]);
  const replay = useCallback(() => {
    skippedAt.current = null;
    told.current = false;
    movedOn.current = false;
    startedAt.current = sceneNow.current + REPLAY_LEAD;
    cutNext.current = true;
    setStill(0);
  }, []);

  // Under reduced motion nothing runs a clock, so the star's still gives way to the galaxy's on a timer, and the
  // galaxy's caption goes after its time, as the sentence does in motion.
  useEffect(() => {
    if (plan?.reducedMotion !== true || !drawn || still >= 2) return;
    const timer = setTimeout(() => setStill(still + 1), (still === 0 ? REDUCED_HOLD : CAPTION_HOLD) * 1000);
    return () => clearTimeout(timer);
  }, [plan, drawn, still]);

  return useMemo(
    () => (plan === null ? null : { plan, at, last, cut, skip, replay, still }),
    [plan, at, last, cut, skip, replay, still],
  );
}
