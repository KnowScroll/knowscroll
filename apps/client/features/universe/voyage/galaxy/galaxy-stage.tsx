import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { advanceClock, startClock } from '../../space/frame-clock';
import { SpaceCanvas } from '../../space/space-canvas';
import type { SpaceFailure, SpaceSurface } from '../../space/space-surface';
import type { GalaxyDrawn, GalaxyFrame, GalaxyRenderer, GalaxyWorld } from './galaxy-renderer';
import { loadGalaxyRenderer } from './load-galaxy-renderer';

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** One drawn frame, for the buttons over it and the frame numbers. */
export interface GalaxyStageDraw {
  readonly t: number;
  readonly drawn: GalaxyDrawn;
  /** When it was drawn (`performance.now()`) and how long the draw took on the CPU. */
  readonly atMs: number;
  readonly drawMs: number;
}

/**
 * The galaxy's canvas (#928, the developer gallery): it makes the renderer on the first surface (three.js comes in then),
 * and draws `frameAt(t)` on the space views' frame clock (at most every 33 ms, a step never over 0.1 s) while `playing`;
 * otherwise it draws once at `stillT`, and again whenever `redraw` changes. What the frame is (where the camera is,
 * how far the galaxy has turned) is the owner's: this only draws it.
 */
export function GalaxyStage({
  world,
  frameAt,
  playing,
  stillT,
  redraw,
  onDrawn,
  onFailure,
  onCanvas,
  covered = false,
}: {
  readonly world: GalaxyWorld;
  readonly frameAt: (t: number) => GalaxyFrame;
  readonly playing: boolean;
  readonly stillT: number;
  /** Changes whenever a still frame must be drawn again (an input under reduced motion, a new stop). */
  readonly redraw: string;
  readonly onDrawn: (draw: GalaxyStageDraw) => void;
  readonly onFailure: (reason: SpaceFailure, detail?: string) => void;
  /** The canvas the galaxy is drawn on, once there is one: the fall copies it to smear the frame toward the black hole. */
  readonly onCanvas?: (canvas: HTMLCanvasElement) => void;
  /**
   * Something opaque is drawn over the galaxy (the fall, inside the black hole): the clock and the frame still run, so
   * time and the camera go on, but the galaxy is not drawn, and the last it drew is what `onDrawn` is handed again.
   */
  readonly covered?: boolean;
}) {
  const [renderer, setRenderer] = useState<GalaxyRenderer | null>(null);
  const owned = useRef<GalaxyRenderer | null>(null);
  const generation = useRef(0);
  const live = useRef({ frameAt, onDrawn, onFailure, onCanvas, covered });
  useEffect(() => {
    live.current = { frameAt, onDrawn, onFailure, onCanvas, covered };
  });
  const lastDrawn = useRef<GalaxyDrawn | null>(null);

  const drawAt = useCallback((target: GalaxyRenderer, t: number) => {
    const startedMs = performance.now();
    let drawn: GalaxyDrawn;
    try {
      const frame = live.current.frameAt(t);
      drawn = live.current.covered && lastDrawn.current !== null ? lastDrawn.current : target.draw(frame);
      lastDrawn.current = drawn;
    } catch (error) {
      live.current.onFailure('render-failed', describe(error));
      return;
    }
    const atMs = performance.now();
    live.current.onDrawn({ t, drawn, atMs, drawMs: atMs - startedMs });
  }, []);

  const onSurface = useCallback(
    (surface: SpaceSurface) => {
      owned.current?.dispose();
      owned.current = null;
      // What the last renderer drew belongs to it: a new renderer (or world) is never handed that frame's anchors.
      lastDrawn.current = null;
      setRenderer(null);
      generation.current += 1;
      const mine = generation.current;
      live.current.onCanvas?.(surface.canvas as HTMLCanvasElement);
      loadGalaxyRenderer()
        .then(({ createGalaxyRenderer }) => {
          if (generation.current !== mine) return;
          const created = createGalaxyRenderer(surface, world);
          owned.current = created;
          setRenderer(created);
        })
        .catch((error: unknown) => {
          if (generation.current === mine) live.current.onFailure('context-creation-failed', describe(error));
        });
    },
    [world],
  );

  const lastT = useRef(stillT);
  const onResize = useCallback(
    (width: number, height: number) => {
      owned.current?.resize(width, height);
      if (owned.current !== null) drawAt(owned.current, lastT.current);
    },
    [drawAt],
  );

  // Playing: the frame clock. Not playing: one still, again on each `redraw`.
  useEffect(() => {
    if (renderer === null) return;
    if (!playing) {
      lastT.current = stillT;
      drawAt(renderer, stillT);
      return;
    }
    let clock = startClock(lastT.current);
    let handle = 0;
    const tick = (nowMs: number): void => {
      const step = advanceClock(clock, nowMs);
      clock = step.clock;
      if (step.draw) {
        lastT.current = clock.t;
        drawAt(renderer, clock.t);
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [renderer, playing, stillT, redraw, drawAt]);

  useEffect(
    () => () => {
      generation.current += 1;
      owned.current?.dispose({ releaseContext: true });
      owned.current = null;
    },
    [],
  );

  return (
    <View style={styles.stage} testID="galaxy-stage">
      <SpaceCanvas
        onSurface={onSurface}
        onResize={onResize}
        onFailure={onFailure}
        onOnScreen={noop}
        preserveDrawingBuffer
      />
    </View>
  );
}

const noop = (): void => {};

const styles = StyleSheet.create({
  stage: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#020308' },
});
