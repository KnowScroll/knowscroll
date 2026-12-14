import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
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

/**
 * A Skip that no frame answers (the loop is paused, reduced motion turned on) still ends the moment, this long after the press.
 * The driver ends it at once in every other case, on its next frame.
 */
const SKIP_ANSWER_MS = 500;
/**
 * The driver has not asked for the moment's state for this long while the screen draws: it has stopped playing it for good (it
 * cannot, for a reason of its own), and the stale chip must not hang. A paused screen is not this: the screen's own frames
 * stop with the driver's, and a gap in them restarts the count.
 */
const LOST_AFTER_MS = 2500;
const PAUSE_GAP_MS = 500;

/** What the screen over the canvas shows of the moment this frame: the sentence, how strongly, and whether it still plays. */
interface Shown {
  readonly line: 0 | 1 | 2;
  readonly opacity: number;
  readonly on: boolean;
}

/** What the screen's own frames ask of the moment while it is up. */
interface Watch {
  /** Its last sentence has gone (or its end was told and no state is left). */
  readonly onGone: () => void;
  readonly hasEnded: () => boolean;
  /** Called every screen frame: the moment may have been lost (the driver stopped asking for it). */
  readonly onTick: () => void;
  /** The Skip chip had the keyboard's focus and is about to go (it reached the galaxy). */
  readonly onChipLeaving: () => void;
}

/**
 * The moment's caption and Skip chip are React; its state is the frame's. This reads the frame's state as the screen draws
 * (its own animation frames, a step of 0.02 in opacity or a change of sentence), so a frame never renders the screen.
 */
function useShown(moment: GalaxyMoment | null, watch: Watch): Shown {
  const [shown, setShown] = useState<Shown>(NONE_SHOWN);
  const live = useRef(watch);
  useEffect(() => {
    live.current = watch;
  });
  useEffect(() => {
    if (moment === null) return;
    let handle = 0;
    let started = false;
    let chipUp = false;
    const tick = (): void => {
      const state = moment.last();
      if (state !== undefined) started = true;
      // Over: it was drawn, or it told that it ended (a frame may have gone by with no state seen).
      else if (started || live.current.hasEnded()) live.current.onGone();
      live.current.onTick();
      const next: Shown =
        state === undefined
          ? NONE_SHOWN
          : { line: state.caption.line, opacity: Math.round(state.caption.opacity * 50) / 50, on: !state.done };
      if (chipUp && !next.on) live.current.onChipLeaving();
      chipUp = next.on;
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
 * once. It tells `onFinish` how it ended at the moment it ended (`shown` for one that reached the galaxy, `skipped` for one
 * cut short; the galaxy is there either way), and `onRelease` once its last sentence has gone. From the moment it ended the
 * stage takes touch and keys again (`GalaxyMomentRun.live`); the last sentence is only an overlay.
 *
 * It is the one place that ends a moment the driver cannot: a Skip no frame answers, a moment the driver has stopped asking
 * for, reduced motion turning on.
 */
function PlayMoment({
  world: given,
  onRun,
  onFinish,
  onRelease,
  stop,
  lift,
  reducedMotion,
  onFocusBack,
}: {
  readonly world: GalaxyWorldData;
  /** How much of the stage's bottom the screen's own chrome covers: the sentence and the chip stand above it. */
  readonly lift: number;
  readonly onRun: (run: GalaxyMomentRun | null) => void;
  readonly onFinish: (ending: MomentEnding) => void;
  readonly onRelease: () => void;
  readonly stop: OverStop | null;
  readonly reducedMotion: boolean;
  /** Gives the keyboard back to the stage when the Skip chip that had it goes. */
  readonly onFocusBack: () => void;
}) {
  // The galaxy as it was when the moment began: a refresh of the data mid-play does not plan it again.
  const [world] = useState(given);
  const ending = useRef<MomentEnding | null>(null);
  const released = useRef(false);
  /** Tells how it ended, once. */
  const end = useCallback(
    (how: MomentEnding) => {
      if (ending.current !== null) return;
      ending.current = how;
      onFinish(how);
    },
    [onFinish],
  );
  const release = useCallback(() => {
    if (released.current) return;
    released.current = true;
    onRelease();
  }, [onRelease]);
  /** Ends it now, without a frame: the galaxy is there already. */
  const endNow = useCallback(
    (how: MomentEnding) => {
      end(how);
      release();
    },
    [end, release],
  );
  const moment = useGalaxyMoment({
    play: true,
    before: world.former,
    shape: world.subject.shape,
    scale: world.subject.scale,
    // Under reduced motion nothing plays (`afterClaim`), so a moment that plays is always the moving one.
    reducedMotion: false,
    openedAt: 0,
    onEnd: end,
  });
  const askedAt = useRef(0);
  // One object for the moment's life: the driver tells a moment's clock by it, and a new object would start the clock again.
  const run = useMemo<GalaxyMomentRun | null>(
    () =>
      moment === null
        ? null
        : {
            systemId: world.systemId,
            at: (seconds) => {
              askedAt.current = performance.now();
              return moment.at(seconds);
            },
            cut: moment.cut,
            live: () => ending.current === null,
          },
    [moment, world.systemId],
  );
  const skipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skip = useCallback(() => {
    if (moment === null || ending.current !== null) return;
    moment.skip();
    // The driver's next frame ends it; if none comes, the press still does.
    if (skipTimer.current === null)
      skipTimer.current = setTimeout(() => {
        if (ending.current === null) endNow('skipped');
      }, SKIP_ANSWER_MS);
  }, [moment, endNow]);
  useEffect(
    () => () => {
      if (skipTimer.current !== null) clearTimeout(skipTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (moment === null || run === null) return;
    onRun(run);
    // Back and Escape skip it; the galaxy is there already, so nothing is cancelled.
    stop?.set(() => {
      if (ending.current !== null) return false;
      skip();
      return true;
    });
    return () => {
      onRun(null);
      stop?.set(null);
    };
  }, [moment, run, onRun, stop, skip]);
  useEffect(() => {
    if (reducedMotion) endNow('skipped');
  }, [reducedMotion, endNow]);
  const lastTick = useRef(0);
  useEffect(() => {
    // The count of the driver's silence begins when the moment is up.
    askedAt.current = performance.now();
    lastTick.current = askedAt.current;
  }, []);
  const shown = useShown(moment, {
    // Its last sentence has gone. A clock that jumped past the end never drew the end: it ran its time, so `shown`.
    onGone: () => endNow('shown'),
    hasEnded: () => ending.current !== null,
    onTick: () => {
      if (ending.current !== null) return;
      const now = performance.now();
      // A gap in the screen's own frames is a pause (the page was hidden): the count starts again after it.
      if (now - lastTick.current > PAUSE_GAP_MS) askedAt.current = now;
      lastTick.current = now;
      if (now - askedAt.current > LOST_AFTER_MS) endNow('skipped');
    },
    onChipLeaving: () => {
      if (Platform.OS !== 'web') return;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.dataset['testid'] === 'galaxy-moment-skip') onFocusBack();
    },
  });
  if (moment === null) return null;
  return (
    <>
      <MomentCaption
        line={shown.line}
        opacity={shown.opacity}
        subject={world.subject.name}
        bottom={lift + CAPTION_ABOVE_CHROME}
      />
      {shown.on ? <MomentSkip onSkip={skip} reducedMotion={false} bottom={lift + SKIP_ABOVE_CHROME} /> : null}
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
 * The rule for the camera: the moment plays where the camera rests at that galaxy's own stop (`at`), never at its heart, and the
 * stage never moves the camera for it: it never flies you to the galaxy, it plays only where you already are. So it waits, with
 * no time limit, until the person comes to the galaxy and the camera has stayed there a moment ({@link REST_BEFORE_MOMENT_MS});
 * the first time it does it is claimed and plays (`useGalaxyMomentClaim`), once, on this device or another. While it plays the
 * camera is the moment's, from the star's stop out to the galaxy stop where the person is (`voyage-driver.ts`); going anywhere,
 * or Back or Escape or a tap, ends it at the galaxy.
 *
 * It is tied to the screen being seen: while the screen is not in front, or an overlay or a map is up (`blocked`), it does not
 * rest, claim or start, and one that is playing when the screen is covered ends at the galaxy, finished `skipped` (the person
 * did not see it through; had it reached the galaxy it is already `shown`).
 *
 * Nothing is read or claimed unless `own` (the person's own Universe, drawn in the new look, with its galaxies read), and
 * under reduced motion the finished galaxy shows (the hook marks it `shown` at once). The layer is mounted whenever the stage has
 * the person's scope, whether or not the galaxies are known this render, so what it remembers is not lost with them.
 */
export function GalaxyMomentLayer({
  scope,
  own,
  at,
  resting,
  blocked,
  worlds,
  height,
  reducedMotion,
  onRun,
  onFocusBack,
}: {
  readonly scope: AccountScope;
  readonly own: boolean;
  /** The galaxy (system id) the camera is at (`galaxyAtStop`), or null: not at a galaxy's stop, or at its heart. */
  readonly at: string | null;
  /** The camera is not in a flight. */
  readonly resting: boolean;
  /** The screen is not in front, or an overlay or a map covers the sky. */
  readonly blocked: boolean;
  /** The galaxies as drawn. */
  readonly worlds: readonly GalaxyWorldData[];
  /** The stage's height, in points: what the screen's bottom chrome covers of it (`StageRoomContext`) is measured from it. */
  readonly height: number;
  readonly reducedMotion: boolean;
  /** Hands the driver the moment's clock as it starts, and null as it ends (`VoyageController.setGalaxyMoment`). */
  readonly onRun: (run: GalaxyMomentRun | null) => void;
  /** Gives the keyboard back to the stage when the Skip chip that had it goes. */
  readonly onFocusBack: () => void;
}) {
  const stop = useContext(GalaxyMomentStopContext);
  const room = useContext(StageRoomContext);
  // The screen's bottom stack (chips, notes, a card) stands over the sky: the sentence and Skip stand clear above it.
  const lift = room === null ? 0 : Math.max(0, height - room.bottom);
  const rested = useRested(blocked ? null : at, resting, REST_BEFORE_MOMENT_MS);
  const drawable = useMemo(() => (rested === null ? NO_GALAXIES : [rested]), [rested]);
  const { playing, finish, release } = useGalaxyMomentClaim({ scope, own, drawable, reducedMotion });
  const found = playing === null ? undefined : worlds.find((each) => each.systemId === playing.systemId);
  // The galaxy it plays in is kept for as long as it plays, though the stage's list of galaxies is made again meanwhile.
  const [kept, setKept] = useState<GalaxyWorldData | null>(null);
  if (found !== undefined && kept !== found) setKept(found);
  const world = found ?? (playing !== null && kept?.systemId === playing.systemId ? kept : undefined);
  return world === undefined ? null : (
    <PlayMoment
      key={world.systemId}
      world={world}
      onRun={onRun}
      onFinish={finish}
      onRelease={release}
      stop={stop}
      lift={lift}
      reducedMotion={reducedMotion}
      onFocusBack={onFocusBack}
    />
  );
}
