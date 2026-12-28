import { useEffect, useImperativeHandle, useLayoutEffect, useState } from 'react';
import { useDisplay } from '../display/display';
import { createSwipeDriver } from './driver';
import type { Beside, SwipeDriver, SwipeSettings } from './driver.types';
import type { SwipeFrameProps } from './swipe-frame.types';
import { useSwipeWords, type Words } from './swipe-word';
import type { Way } from './ways';

const NONE = {};

/** The part of a frame that both platforms share: the driver with the newest props, and what is drawn beside the picture. */
export function useSwipeDriver(props: SwipeFrameProps): {
  readonly driver: SwipeDriver;
  readonly words: Words;
  /** The way whose neighbour is there. */
  readonly shown: Way | undefined;
} {
  const { ways, onMove, enabled, itemKey, swapsInPlace = false, beside = NONE, onHint, onFollow, ref } = props;
  const { reducedMotion: still } = useDisplay();
  const settings: SwipeSettings = { ways, enabled, still, swapsInPlace, beside, onMove, onHint, onFollow };
  const [words, tell] = useSwipeWords();
  const [there, setThere] = useState<Beside | undefined>();
  const [driver] = useState(() => createSwipeDriver(settings, { tell, show: setThere }));
  useLayoutEffect(() => {
    driver.update(settings);
  });
  useImperativeHandle(ref, () => driver, [driver]);
  useLayoutEffect(() => {
    if (!enabled) driver.drop();
  }, [driver, enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    driver.hint();
    return driver.stopHint;
  }, [driver, enabled, itemKey]);
  // The neighbours of the picture before are not those of this one.
  return { driver, words, shown: there?.of === itemKey ? there.way : undefined };
}

/** Lets what is new come in, when it is mounted and whenever another takes its place. After the picture is placed. */
export function useArrival(driver: SwipeDriver, itemKey: string): void {
  useLayoutEffect(() => {
    driver.arrive(itemKey);
  }, [driver, itemKey]);
  useLayoutEffect(() => () => driver.stop(), [driver]);
}
