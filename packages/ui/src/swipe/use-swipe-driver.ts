import { useImperativeHandle, useLayoutEffect, useState } from 'react';
import { useDisplay } from '../display/display';
import { createSwipeDriver, type SwipeDriver, type SwipeSettings } from './driver';
import type { SwipeFrameProps } from './swipe-frame.types';
import { useSwipeWords, type Words } from './swipe-word';

/** The part of a frame that both platforms share: the driver with the newest props, and what is said beside the picture. */
export function useSwipeDriver({ ways, onMove, enabled, swapsInPlace = false, onFollow, ref }: SwipeFrameProps): {
  readonly driver: SwipeDriver;
  readonly words: Words;
} {
  const { reducedMotion: still } = useDisplay();
  const settings: SwipeSettings = { ways, enabled, still, swapsInPlace, onMove, onFollow };
  const [words, tell] = useSwipeWords();
  const [driver] = useState(() => createSwipeDriver(settings, tell));
  useLayoutEffect(() => {
    driver.update(settings);
  });
  useImperativeHandle(ref, () => driver, [driver]);
  useLayoutEffect(() => {
    if (!enabled) driver.drop();
  }, [driver, enabled]);
  return { driver, words };
}

/** Lets what is new come in, when it is mounted and whenever another takes its place. After the picture is placed. */
export function useArrival(driver: SwipeDriver, itemKey: string): void {
  useLayoutEffect(() => {
    driver.arrive();
  }, [driver, itemKey]);
  useLayoutEffect(() => () => driver.stop(), [driver]);
}
