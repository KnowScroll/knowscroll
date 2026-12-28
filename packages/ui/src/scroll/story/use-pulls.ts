import type { RefObject } from 'react';
import type { PullWay } from './pull';

/** Native has no pull yet: the next cover and Back are buttons there. The gesture module brings it. */
export function usePulls(_scroller: RefObject<unknown>, _onPull: (way: PullWay) => void): void {}
