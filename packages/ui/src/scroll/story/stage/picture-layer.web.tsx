import { useLayoutEffect, useRef } from 'react';
import type { Staging } from '@knowscroll/scroll-model/stage';
import type { StoryFrame } from '../frame';
import type { Motion } from '../motion';
import type { CanvasStage } from './canvas-stage';
import { useLate } from '../use-late';
// Named with its ending, because only this one has a canvas; on the web both names are the same file.
import { lateStage } from './load-stage.web';

/** Calls back when the page has nothing better to do. Safari has no such call and gets a short wait. */
function whenIdle(work: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const asked = window.requestIdleCallback(work, { timeout: 600 });
    return () => window.cancelIdleCallback(asked);
  }
  const timer = setTimeout(work, 60);
  return () => clearTimeout(timer);
}

/** Web: the drawn picture, on a canvas that fills its frame. It draws when the motion says so (`use-clock` stops it out of sight). */
export function PictureLayer({
  staging,
  frame,
  titleEnds,
  motion,
}: {
  readonly staging: Staging;
  readonly frame: StoryFrame;
  /** How high above the ground of the cover its words end; null when they stand beside the picture. */
  readonly titleEnds: number | null;
  readonly motion: Motion;
}) {
  const module = useLate(lateStage);
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (element === null || module === null) return undefined;
    const stage: CanvasStage = module.createCanvasStage(element, staging);
    stage.resize(frame, titleEnds);
    let ahead = 0;
    let cancel = (): void => undefined;
    const leave = motion.follow((look) => {
      stage.draw(look);
      const next = Math.floor(look.position) + 1;
      if (next === ahead) return;
      ahead = next;
      cancel();
      cancel = whenIdle(() => stage.prepare(next));
    });
    return () => {
      leave();
      cancel();
    };
  }, [module, staging, frame, titleEnds, motion]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-testid="story-picture"
      data-ready={module === null ? undefined : 'true'}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: frame.picture.width,
        height: frame.height,
        pointerEvents: 'none',
      }}
    />
  );
}
