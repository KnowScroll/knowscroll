import type { MoreArt } from '@knowscroll/scroll-stage/more-things';
import { createLate, type Late, type Network } from '../late';

const network: Network = {
  isOn: () => navigator.onLine,
  whenBack: (callback) => window.addEventListener('online', callback, { once: true }),
};

/** Web: the drawings come in a file of their own, when the first Scroll or cover is shown. */
export const lateStage = createLate(() => import('./canvas-stage'), network);

/** The drawings of the objects and machines are a second file. Only a staging that shows one asks for it. */
export const lateMoreThings: Late<MoreArt> = createLate(
  () => import('@knowscroll/scroll-stage/more-things').then(({ MORE_ART }) => MORE_ART),
  network,
);
