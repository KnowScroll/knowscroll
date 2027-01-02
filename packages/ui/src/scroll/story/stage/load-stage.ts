import type { MoreArt } from '@knowscroll/scroll-stage/more-things';
import { createLate, type Late, type Network } from '../late';

const noNetwork: Network = { isOn: () => true, whenBack: () => undefined };

/**
 * Native: the app carries the drawings with it; they are only started late, so that opening the app does not wait for them. They need no
 * network.
 */
export const lateStage = createLate(() => import('./svg-stage'), noNetwork);

/** Never asked for here: `svg-stage` brings the objects and machines itself, because a second file would spare a phone nothing. */
export const lateMoreThings: Late<MoreArt> = createLate(
  () => import('@knowscroll/scroll-stage/more-things').then(({ MORE_ART }) => MORE_ART),
  noNetwork,
);
