import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type { GalaxyWorldData } from './galaxy-data';
import { useGalaxyMoment, type GalaxyMoment, type MomentEnding } from './galaxy-moment-play';
import { MomentCaption, MomentSkip } from './galaxy-moment-parts';
import { useGalaxyMomentClaim } from './use-galaxy-moment-claim';
import type { OverStop } from '../over-stop';
import { StageRoomContext } from '../stage-room';
import type { GalaxyMomentRun } from '../voyage-control';

/**
 * What the screen asks of the stage when Back or Escape comes while the moment plays: skip it, and say whether there was one
 * (`over-stop.ts` has the same shape). Null where nothing plays (the switch off, a friend's Universe, the gallery).
 */
export const GalaxyMomentStopContext = createContext<OverStop | null>(null);

/**
 * How long the camera must have rested at the galaxy before the moment is asked for. The stage's target changes a frame before
 * the driver starts the flight to it, so for that frame the camera looks to be at rest at a place it has not yet reached:
 * resting is told by a camera that stays, not by one frame.
 */
export const REST_BEFORE_MOMENT_MS = 400;

/** The chip and the sentence stand this far above what the screen's own chrome covers at the bottom (the sentence above the chip). */
const SKIP_ABOVE_CHROME = 12;
const CAPTION_ABOVE_CHROME = 84;

/** Nothing of the moment is on the screen. */
const NONE_SHOWN = { line: 0, opacity: 0, on: false } as const;
const NO_GALAXIES: readonly string[] = [];

/** What the screen over the canvas shows of the moment this frame: the sentence, how strongly, and whether it still plays. */
interface Shown {
  readonly line: 0 | 1 | 2;
  readonly opacity: number;
  readonly on: boolean;
}

/**
 * The moment's caption and Skip chip are React; its state is the frame's. This reads the frame's state as the screen draws
 * (its own animation frames, a step of 0.02 in opacity or a change of sentence), so a frame never renders the screen.
 */
function useShown(moment: GalaxyMoment | null, onGone: () => void, hasEnded: () => boolean): Shown {
  const [shown, setShown] = useState<Shown>(NONE_SHOWN);
  const live = useRef({ onGone, hasEnded });
  useEffect(() => {
    live.current = { onGone, hasEnded };
  });
  useEffect(() => {
    if (moment === null) return;
    let handle = 0;
    let started = false;
    const tick = (): void => {
      const state = moment.last();
      if (state !== undefined) started = true;
      // Over: it was drawn, or it told that it ended (a frame may have gone by with no state seen).
      else if (started || live.current.hasEnded()) live.current.onGone();
      const next: Shown =
        state === undefined
          ? NONE_SHOWN
          : { line: state.caption.line, opacity: Math.round(state.caption.opacity * 50) / 50, on: !state.done };
      setShown((now) => (now.line === next.line && now.opacity === next.opacity && now.on === next.on ? now : next));
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [moment]);
  return shown;
}

/**
 * The moment of promotion, playing in one galaxy (#984). Mounted for one granted moment (keyed by its galaxy); it plans the
 * moment (`useGalaxyMoment`) and hands the driver its clock, shows its caption and Skip chip, and puts Skip where Back and
 * Escape reach it. The moment's own clock starts at 0 on the first frame the driver draws it, so the star it was is seen at
 * once. It tells `onFinish` how it ended once its last sentence has gone: the mark is `shown` for one that reached the galaxy
 * and `skipped` for one cut short, and the galaxy is there either way.
 */
function PlayMoment({
  world,
  onRun,
  onFinish,
  stop,
  lift,
}: {
  readonly world: GalaxyWorldData;
  /** How much of the stage's bottom the screen's own chrome covers: the sentence and the chip stand above it. */
  readonly lift: number;
  readonly onRun: (run: GalaxyMomentRun | null) => void;
  readonly onFinish: (ending: MomentEnding) => void;
  readonly stop: OverStop | null;
}) {
  const ending = useRef<MomentEnding | null>(null);
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current || ending.current === null) return;
    finished.current = true;
    onFinish(ending.current);
  }, [onFinish]);
  const moment = useGalaxyMoment({
    play: true,
    before: world.former,
    shape: world.subject.shape,
    scale: world.subject.scale,
    // Under reduced motion nothing plays (`afterClaim`), so a moment that plays is always the moving one.
    reducedMotion: false,
    openedAt: 0,
    onEnd: (how) => {
      ending.current = how;
    },
  });
  // One object for the moment's life: the driver tells a moment's clock by it, and a new object would start the clock again.
  const run = useMemo<GalaxyMomentRun | null>(
    () => (moment === null ? null : { systemId: world.systemId, at: moment.at, cut: moment.cut }),
    [moment, world.systemId],
  );
  useEffect(() => {
    if (moment === null || run === null) return;
    onRun(run);
    // Back and Escape skip it; the galaxy is there already, so nothing is cancelled.
    stop?.set(() => {
      if (moment.last()?.done !== false) return false;
      moment.skip();
      return true;
    });
    return () => {
      onRun(null);
      stop?.set(null);
    };
  }, [moment, run, onRun, stop]);
  // Leaving after it ended, before its last sentence has gone, still tells how it ended.
  useEffect(() => finish, [finish]);
  // Its last sentence has gone. A clock that jumped past the end (the tab was away) never drew the end: it ran its time, so `shown`.
  const gone = useCallback(() => {
    ending.current ??= 'shown';
    finish();
  }, [finish]);
  const shown = useShown(moment, gone, () => ending.current !== null);
  if (moment === null) return null;
  return (
    <>
      {shown.line === 0 ? null : (
        <MomentCaption
          line={shown.line}
          opacity={shown.opacity}
          subject={world.subject.name}
          bottom={lift + CAPTION_ABOVE_CHROME}
        />
      )}
      {shown.on ? <MomentSkip onSkip={moment.skip} reducedMotion={false} bottom={lift + SKIP_ABOVE_CHROME} /> : null}
    </>
  );
}

/**
 * `at` once the camera has been resting there for `ms`; null before that, and at once when `at` goes. Only resting counts: a
 * flight that starts before the time is up starts the time again. Once it is up it stays up for as long as `at` stays, whatever
 * the camera does (a short flight inside the stop is not leaving it).
 */
function useRested(at: string | null, resting: boolean, ms: number): string | null {
  const [rested, setRested] = useState<string | null>(null);
  // Away from every galaxy it is forgotten, so coming back waits again.
  if (at === null && rested !== null) setRested(null);
  useEffect(() => {
    if (at === null || !resting || rested === at) return;
    const timer = setTimeout(() => setRested(at), ms);
    return () => clearTimeout(timer);
  }, [at, resting, rested, ms]);
  return at !== null && rested === at ? at : null;
}

/**
 * The hook-in of the moment a star becomes a galaxy (#984) to the voyage stage, in the person's own Universe only.
 *
 * The rule for the camera: the moment plays where the camera rests at that galaxy's own stop (`at`), never at its heart and
 * never in a flight, and the stage never moves the camera for it. So it waits, with no time limit, until the person comes to
 * the galaxy and the camera has stayed there a moment ({@link REST_BEFORE_MOMENT_MS}); the first time it does it is claimed
 * and plays (`useGalaxyMomentClaim`), once, on this device or another. While
 * it plays the camera is the moment's, from the star's stop out to the galaxy stop where the person is (`voyage-driver.ts`);
 * going anywhere, or Back or Escape or a tap, ends it at the galaxy.
 *
 * Nothing is read or claimed unless `own` (the person's own Universe, drawn in the new look, with its galaxies read), and
 * under reduced motion the finished galaxy shows (the hook marks it `shown` at once).
 */
export function GalaxyMomentLayer({
  scope,
  own,
  at,
  resting,
  worlds,
  height,
  reducedMotion,
  onRun,
}: {
  readonly scope: AccountScope;
  readonly own: boolean;
  /** The galaxy (system id) the camera is at (`galaxyAtStop`), or null: not at a galaxy's stop, or at its heart. */
  readonly at: string | null;
  /** The camera is not in a flight. */
  readonly resting: boolean;
  /** The galaxies as drawn. */
  readonly worlds: readonly GalaxyWorldData[];
  /** The stage's height, in points: what the screen's bottom chrome covers of it (`StageRoomContext`) is measured from it. */
  readonly height: number;
  readonly reducedMotion: boolean;
  /** Hands the driver the moment's clock as it starts, and null as it ends (`VoyageController.setGalaxyMoment`). */
  readonly onRun: (run: GalaxyMomentRun | null) => void;
}) {
  const stop = useContext(GalaxyMomentStopContext);
  const room = useContext(StageRoomContext);
  // The screen's bottom stack (chips, notes, a card) stands over the sky: the sentence and Skip stand clear above it.
  const lift = room === null ? 0 : Math.max(0, height - room.bottom);
  const rested = useRested(at, resting, REST_BEFORE_MOMENT_MS);
  const drawable = useMemo(() => (rested === null ? NO_GALAXIES : [rested]), [rested]);
  const { playing, finish } = useGalaxyMomentClaim({ scope, own, drawable, reducedMotion });
  const world = playing === null ? undefined : worlds.find((each) => each.systemId === playing.systemId);
  return world === undefined ? null : (
    <PlayMoment key={world.systemId} world={world} onRun={onRun} onFinish={finish} stop={stop} lift={lift} />
  );
}
