/**
 * On the web a screen's code arrives the first time it is opened (`app.json`, granular chunking). This fetches the code of the
 * screens a person can walk to after the first paint, one file at a time, so opening one stays immediate and a person's own
 * request keeps the line. A screen's files are only downloaded and registered: no module runs until the screen is opened.
 *
 * The first file that does not arrive ends it. A page from before a deploy asks for names that are gone, and the server lets
 * the browser keep that answer for a year, so every further request would leave one more name broken after a rollback.
 *
 * Nothing is fetched for a person who asked their browser to save data, nor under `expo start`, where each file asked for
 * makes Metro build a bundle. `screen-preload.web.test.ts` holds this list to the files in `app/`.
 */
declare function __prefetchImport(path: string): void;

/** Expo's loader of a screen's files (`expo/src/async-require`), where Metro's `import()` looks for it. */
type LoadFiles = (files: string | readonly string[]) => Promise<void>;
const runtime = globalThis as unknown as Record<string, LoadFiles | undefined> & { __METRO_GLOBAL_PREFIX__?: string };
const loaderName = () => `${runtime.__METRO_GLOBAL_PREFIX__ ?? ''}__loadBundleAsync`;

/**
 * The files a screen's code is in. `__prefetchImport` returns nothing and swallows a failure, so it cannot be waited for. It
 * looks the loader up at the moment of the call, so for that one call a stand-in only notes what it is asked for.
 */
function filesOf(screen: () => void, loader: LoadFiles): readonly string[] {
  let files: readonly string[] = [];
  runtime[loaderName()] = (asked) => {
    files = typeof asked === 'string' ? [asked] : asked;
    return Promise.resolve();
  };
  try {
    screen();
  } finally {
    runtime[loaderName()] = loader;
  }
  return files;
}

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
  () => __prefetchImport('../app/rooms/index'),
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
  if (__DEV__ || network?.saveData === true) return () => {};
  let next = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let idle: number | undefined;
  const fetchNext = async () => {
    const screen = screens[next++];
    const load = runtime[loaderName()];
    if (screen === undefined || load === undefined) return;
    try {
      for (const file of filesOf(screen, load)) {
        if (stopped) return;
        await load(file);
      }
    } catch {
      return;
    }
    if (!stopped) wait(BETWEEN_SCREENS_MS);
  };
  // Safari has no `requestIdleCallback`: the wait alone keeps the work off the first paint there.
  const wait = (delay: number) => {
    timer = setTimeout(() => {
      if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(() => void fetchNext());
      else void fetchNext();
    }, delay);
  };
  wait(AFTER_FIRST_PAINT_MS);
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
  };
}
