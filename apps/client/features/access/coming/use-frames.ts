import { useEffect } from 'react';
import { FRAME_INTERVAL_MS } from '../../universe/space/frame-clock';

/** Calls `frame` with the seconds since the last call, at most 30 times a second, for as long as `running`. */
export function useFrames(running: boolean, frame: (seconds: number) => void): void {
  useEffect(() => {
    if (!running) return undefined;
    let last: number | undefined;
    let request = requestAnimationFrame(function next(now) {
      request = requestAnimationFrame(next);
      // A stamp a little early still counts, or a 60 Hz display would skip every other frame.
      if (last !== undefined && now - last < FRAME_INTERVAL_MS - 1) return;
      frame(last === undefined ? 0 : (now - last) / 1000);
      last = now;
    });
    return () => cancelAnimationFrame(request);
  }, [running, frame]);
}
