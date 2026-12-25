/**
 * On the web a screen's code arrives the first time it is opened (`app.json`, granular chunking). This fetches the code of the
 * screens a person can walk to after the first paint, one screen at a time while the browser is idle, so opening one stays
 * immediate. `__prefetchImport` only downloads and registers a route's chunks: no module runs until the screen is opened.
 * A download that fails is forgotten by Expo's loader, so opening the screen asks again. A person who asked their browser to
 * save data gets nothing ahead of time.
 *
 * `screen-preload.web.test.ts` holds this list to the files in `app/`.
 */
declare function __prefetchImport(path: string): void;

/** Operator pages and the developer gallery are not linked from anything a reader sees, so they are never fetched ahead. */
const screens: readonly (() => void)[] = [
  () => __prefetchImport('../app/(tabs)/_layout'),
  () => __prefetchImport('../app/index'),
  () => __prefetchImport('../app/+not-found'),
  () => __prefetchImport('../app/(tabs)/explore'),
  () => __prefetchImport('../app/(tabs)/universe'),
  () => __prefetchImport('../app/(tabs)/conversations'),
  () => __prefetchImport('../app/(tabs)/saved'),
  () => __prefetchImport('../app/scroll/[assetId]'),
  () => __prefetchImport('../app/reel/[assetId]'),
  () => __prefetchImport('../app/(tabs)/account/_layout'),
  () => __prefetchImport('../app/(tabs)/account/index'),
  () => __prefetchImport('../app/(tabs)/account/accessibility'),
  () => __prefetchImport('../app/(tabs)/account/appearance'),
  () => __prefetchImport('../app/(tabs)/account/matching'),
  () => __prefetchImport('../app/(tabs)/account/notifications'),
  () => __prefetchImport('../app/(tabs)/account/requests'),
  () => __prefetchImport('../app/(tabs)/account/privacy/index'),
  () => __prefetchImport('../app/(tabs)/account/privacy/clear'),
  () => __prefetchImport('../app/(tabs)/account/privacy/delete'),
  () => __prefetchImport('../app/(tabs)/account/privacy/export'),
  () => __prefetchImport('../app/(tabs)/account/privacy/shared-links'),
  () => __prefetchImport('../app/(tabs)/account/privacy/visibility'),
  () => __prefetchImport('../app/conversations/[conversationId]'),
  () => __prefetchImport('../app/conversations/new'),
  () => __prefetchImport('../app/conversations/search'),
  () => __prefetchImport('../app/threads/[threadId]/index'),
  () => __prefetchImport('../app/threads/[threadId]/b/[nodeId]'),
  () => __prefetchImport('../app/threads/[threadId]/read/[assetId]'),
  () => __prefetchImport('../app/threads/[threadId]/snippet/[messageId]'),
  () => __prefetchImport('../app/rooms/[roomId]/_layout'),
  () => __prefetchImport('../app/rooms/[roomId]/index'),
  () => __prefetchImport('../app/rooms/[roomId]/feed'),
  () => __prefetchImport('../app/rooms/[roomId]/threads'),
  () => __prefetchImport('../app/rooms/[roomId]/t/[discussionId]'),
  () => __prefetchImport('../app/rooms/join'),
  () => __prefetchImport('../app/friends/index'),
  () => __prefetchImport('../app/friends/invite'),
  () => __prefetchImport('../app/visit/[handle]'),
  () => __prefetchImport('../app/(auth)/_layout'),
  () => __prefetchImport('../app/(auth)/welcome'),
  () => __prefetchImport('../app/(auth)/signin/index'),
  () => __prefetchImport('../app/(auth)/signin/link'),
  () => __prefetchImport('../app/(auth)/redeem'),
  () => __prefetchImport('../app/(auth)/recover'),
];

/** Long enough for the first screen's own reads and pictures to be under way before anything is fetched ahead. */
const AFTER_FIRST_PAINT_MS = 2500;
const BETWEEN_SCREENS_MS = 100;

/** Starts fetching ahead; the returned function stops it. */
export function preloadScreens(): () => void {
  // eslint-disable-next-line no-restricted-syntax -- The browser's network information, not a database connection.
  const network = (navigator as Navigator & { readonly connection?: { readonly saveData?: boolean } }).connection;
  if (network?.saveData === true) return () => {};
  let next = 0;
  let timer: ReturnType<typeof setTimeout>;
  let idle: number | undefined;
  const fetchNext = () => {
    screens[next++]?.();
    if (next < screens.length) wait(BETWEEN_SCREENS_MS);
  };
  // Safari has no `requestIdleCallback`: the wait alone keeps the work off the first paint there.
  const wait = (delay: number) => {
    timer = setTimeout(() => {
      if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(fetchNext);
      else fetchNext();
    }, delay);
  };
  wait(AFTER_FIRST_PAINT_MS);
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
  };
}
