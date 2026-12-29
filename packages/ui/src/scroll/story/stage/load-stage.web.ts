import { createLate } from '../late';

/** Web: the drawings come in a file of their own, when the first Scroll or cover is shown. */
export const lateStage = createLate(() => import('./canvas-stage'), {
  isOn: () => navigator.onLine,
  whenBack: (callback) => window.addEventListener('online', callback, { once: true }),
});
