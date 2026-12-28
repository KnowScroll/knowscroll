import { createLate } from '../late';

/** Native: the app carries the drawings with it; they are only started late, so that opening the app does not wait for them. */
export const lateStage = createLate(() => import('./svg-stage'));
