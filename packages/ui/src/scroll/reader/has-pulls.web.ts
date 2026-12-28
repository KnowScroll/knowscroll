/** Web: whether there is a finger here that can pull the page past its end. */
export const hasPulls = (): boolean => typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
