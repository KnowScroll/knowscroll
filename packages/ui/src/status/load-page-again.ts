/** Native ships all of its code inside the app, so there is nothing to load again (`load-page-again.web.ts`). */
export const loadPageAgain = (): Promise<void> => Promise.resolve();
