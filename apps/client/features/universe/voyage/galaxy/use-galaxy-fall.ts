import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpaceFailure } from '../../space/space-surface';
import type { FlightPlan } from '../flight';
import { fallWords } from './fall-marks';
import {
  fallCamera,
  fallTurn,
  HEART,
  leaveFall,
  momentAt,
  planFallIn,
  planFallOut,
  skipFall,
  canAbort,
  startFall,
  type FallCamera,
  type FallRun,
  type LeaveTo,
} from './fall-run';
import { flatWanted, tooSlow, withGap, type ShaderMode } from './fall-shader';
import type { CameraNow } from './galaxy-flights';
import { planGalaxyFlight } from './galaxy-flights';
import { galaxyChain, type GalaxyDistances, type GalaxyPlaces, type GalaxyTarget } from './galaxy-stops';
import { lookByDrag, lookByKey, type Look } from './inside-field';

/** How a fall ended: the flight that takes the camera on from the hole, and what the screen should keep of the fall. */
export interface FallExit {
  /** Where the flight goes: the galaxy, a star, the hole stop, or where Back found you. */
  readonly to: GalaxyTarget;
  readonly from: GalaxyTarget;
  readonly plan: FlightPlan;
  /** Scene time the flight leaves. */
  readonly startedAt: number;
  /** How far the fall turned the galaxy, radians: the screen keeps it, so nothing jumps back. */
  readonly turn: number;
  /** Came out through the jet: a white flash follows. */
  readonly flash: boolean;
}

export interface GalaxyFallInput {
  /** A fall the address asked for (a still, a film or one that starts as the page opens); null for none. */
  readonly fixed: FallRun | null;
  /** The first look inside (the address may turn it for a still). */
  readonly firstLook: Look;
  readonly mode: ShaderMode;
  readonly motion: boolean;
  readonly distances: GalaxyDistances;
  readonly placesAt: (t: number) => GalaxyPlaces;
  /** The camera as last drawn. */
  readonly camera: () => CameraNow | null;
  /** The scene time of the frame just drawn; null before the first. */
  readonly t: number | null;
  /** The place was flown to before: the way in and out take 0.55 of their time. */
  readonly seen: (target: GalaxyTarget) => boolean;
  /** "Fall in" was pressed: the screen puts its card away and rests at the hole stop. */
  readonly onBegin: () => void;
  /** The fall is over: the screen applies the flight. */
  readonly onExit: (exit: FallExit) => void;
}

/** The galaxy's own stop: where a way out leads. */
const GALAXY: GalaxyTarget = { stop: 'galaxy', star: null };

/**
 * The fall into a black hole, held (#983): one run at a time, where you look inside, whether the shader is flat, and the
 * ways in and out. It decides when the fall ends and what flight follows; the screen owns the camera's other states
 * (`onBegin`, `onExit`) and draws the layer (`galaxy-fall-layer.tsx`). The run's own rules are `fall-run.ts`'s.
 */
export function useGalaxyFall(input: GalaxyFallInput) {
  const [live, setLive] = useState<FallRun | null>(null);
  const [ended, setEnded] = useState(false);
  const [look, setLook] = useState(input.firstLook);
  const [flashSince, setFlashSince] = useState<number | null>(null);
  const [lost, setLost] = useState(false);
  const [slow, setSlow] = useState(false);
  const gaps = useRef<number[]>([]);
  /** Set the moment a fall ends, before any render: a second tick, key or press in the same frame cannot end it again. */
  const finished = useRef(false);
  const run = ended ? null : (live ?? input.fixed);
  const latest = useRef({ input, run });
  useEffect(() => {
    latest.current = { input, run };
  });

  const holeOf = useCallback(
    (places: GalaxyPlaces) => ({ centre: places.galaxy, distance: input.distances.heart }),
    [input.distances],
  );

  /** The camera the fall holds at `t`, and how far it has turned the galaxy; null when no fall holds it. */
  const cameraAt = useCallback(
    (t: number, places: GalaxyPlaces): { readonly camera: FallCamera; readonly turn: number } | null => {
      if (run === null) return null;
      const moment = momentAt(run, t);
      if (moment.step === 'out' && run.leave === null) return null;
      const chains = {
        from: galaxyChain(run.from, places, input.distances),
        to: galaxyChain(HEART, places, input.distances),
      };
      return { camera: fallCamera(run, moment, holeOf(places), chains), turn: fallTurn(run, t) };
    },
    [run, input.distances, holeOf],
  );

  const finish = useCallback(
    (current: FallRun, t: number, to: GalaxyTarget, flash: boolean, after: 'jet' | 'camera') => {
      // `ended` only shows on the next render, so a second call before it (a tick and a key in one frame) is turned away here.
      if (finished.current) return;
      finished.current = true;
      const { input: now } = latest.current;
      const places = now.placesAt(t);
      const hole = { centre: places.galaxy, distance: now.distances.heart };
      const moment = momentAt(current, t);
      const camera = fallCamera(current, moment, hole, {
        from: galaxyChain(current.from, places, now.distances),
        to: galaxyChain(HEART, places, now.distances),
      });
      const plan =
        after === 'jet'
          ? planFallOut(to, hole, t, places, now.distances)
          : planGalaxyFlight(
              HEART,
              to,
              { t, focus: camera.focus, distance: camera.distance },
              places,
              now.distances,
              now.seen(to),
            );
      setEnded(true);
      setLive(null);
      setFlashSince(flash && now.motion ? t : null);
      now.onExit({ to, from: HEART, plan, startedAt: t, turn: fallTurn(current, t), flash });
    },
    [],
  );

  /** A new run at `t`: kept, or, if it has already come out of the jet (a skip, or reduced motion's cut), finished. */
  const settle = useCallback(
    (next: FallRun, t: number): void => {
      if (next.leave !== null && momentAt(next, t).step === 'out') finish(next, t, next.leave.to, true, 'jet');
      else setLive(next);
    },
    [finish],
  );

  /** A frame was drawn at `t`: when the jet is over, the flash and the flight out. */
  const tick = useCallback(
    (t: number): void => {
      const current = latest.current.run;
      if (current !== null && current.leave !== null && momentAt(current, t).step === 'out')
        finish(current, t, current.leave.to, true, 'jet');
    },
    [finish],
  );

  /** "Fall in": from where the camera is. */
  const begin = useCallback(
    (from: GalaxyTarget): void => {
      const camera = input.camera();
      if (camera === null) return;
      const plan = input.motion
        ? planFallIn(from, camera, input.placesAt(camera.t), input.distances, input.seen(HEART))
        : null;
      gaps.current = [];
      finished.current = false;
      setSlow(false);
      setLost(false);
      setLook(input.firstLook);
      setFlashSince(null);
      setEnded(false);
      setLive(startFall(from, camera.t, plan, !input.motion));
      input.onBegin();
    },
    [input],
  );

  const skip = useCallback((): void => {
    const camera = latest.current.input.camera();
    const current = latest.current.run;
    if (camera !== null && current !== null) settle(skipFall(current, camera.t), camera.t);
  }, [settle]);

  const leave = useCallback(
    (to: LeaveTo): void => {
      const camera = latest.current.input.camera();
      const current = latest.current.run;
      if (camera === null || current === null) return;
      const target: GalaxyTarget = to === 'out' ? GALAXY : { stop: 'star', star: to };
      settle(leaveFall(current, camera.t, target), camera.t);
    },
    [settle],
  );

  /**
   * Back and Escape. Before the plunge, back out: to where you were while still flying in, to the hole stop after.
   * In the plunge it goes ahead (you cannot turn back past the horizon). Inside, it leaves overhead; in the jet, it
   * goes ahead. True when it was the fall's.
   */
  const back = useCallback((): boolean => {
    const camera = latest.current.input.camera();
    const current = latest.current.run;
    if (camera === null || current === null) return false;
    const moment = momentAt(current, camera.t);
    if (moment.step === 'out') return false;
    if (canAbort(moment.step)) {
      finish(current, camera.t, moment.step === 'in' ? current.from : HEART, false, 'camera');
      return true;
    }
    settle(moment.step === 'inside' ? leaveFall(current, camera.t, GALAXY) : skipFall(current, camera.t), camera.t);
    return true;
  }, [finish, settle]);

  /**
   * The fall is cut short where it stands (the screen is covered, or the person is no longer at the heart): no jet, no flash, no
   * flight of its own. `onExit` is told it came out to the hole stop, and the screen puts the camera back.
   */
  const abandon = useCallback((): void => {
    const camera = latest.current.input.camera();
    const current = latest.current.run;
    if (camera !== null && current !== null) finish(current, camera.t, HEART, false, 'camera');
  }, [finish]);

  /** A key: looking round, inside. True when it was the fall's. */
  const key = useCallback(
    (name: string): boolean => {
      const camera = latest.current.input.camera();
      const current = latest.current.run;
      if (camera === null || current === null || momentAt(current, camera.t).step !== 'inside') return false;
      const next = lookByKey(look, name);
      if (next === null) return false;
      setLook(next);
      return true;
    },
    [look],
  );

  /** A finger lands: the look it moves from. */
  const lookRef = useRef(look);
  const dragFrom = useRef(look);
  useEffect(() => {
    lookRef.current = look;
  });
  const startDrag = useCallback((): void => {
    dragFrom.current = lookRef.current;
  }, []);
  /** The finger has moved `dx` and `dy` points since it landed. */
  const drag = useCallback((dx: number, dy: number): void => setLook(lookByDrag(dragFrom.current, dx, dy)), []);

  /**
   * One galaxy frame was drawn `gapMs` after the last. The screen hands every frame it draws while it plays, from the
   * flight in to the hole and the fall's edge as much as the fall itself, and `begin` clears them, so the twelve kept
   * are the latest frames drawn since "Fall in". When their middle gap is over 80 ms the flat picture takes over.
   */
  const noteGap = useCallback((gapMs: number): void => {
    gaps.current = withGap(gaps.current, gapMs);
    if (tooSlow(gaps.current)) setSlow(true);
  }, []);

  const onShaderFailure = useCallback((_reason: SpaceFailure): void => setLost(true), []);

  const moment = run === null || input.t === null ? null : momentAt(run, input.t);
  return {
    run,
    moment,
    look,
    startDrag,
    drag,
    flashSince,
    /** The header's words during the fall; null when it has none to say (no fall, or on the way out). */
    wordsFor: (galaxy: { readonly name: string; readonly question: string | null }) =>
      moment === null ? null : fallWords(moment, galaxy),
    flat: flatWanted(input.mode, lost, slow),
    begin,
    skip,
    leave,
    back,
    abandon,
    key,
    cameraAt,
    tick,
    noteGap,
    onShaderFailure,
  };
}
