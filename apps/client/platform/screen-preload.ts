/** Native ships every screen inside the app, so there is nothing to fetch ahead (`screen-preload.web.ts`). */
export function preloadScreens(): () => void {
  return () => {};
}
