/**
 * Web (jest-expo/web, jsdom): which screens' code is fetched ahead, one file at a time, and when nothing is. Metro's
 * `__prefetchImport` and Expo's loader are stood in for here; that a fetched screen opens in the real export is checked by
 * the Playwright smoke (`e2e/first-load-smoke.spec.ts`).
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { preloadScreens } from './screen-preload.web';

type Loader = (files: string | readonly string[]) => Promise<void>;
const runtime = globalThis as unknown as {
  __DEV__: boolean;
  __loadBundleAsync?: Loader;
  __prefetchImport?: (route: string) => void;
};

/** Every route a reader can walk to: not the root layout (it is the start), nor operator and gallery pages. */
const readerRoutes = readdirSync(join(__dirname, '../app'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx'))
  .map((file) => file.replaceAll('\\', '/').replace(/\.tsx$/u, ''))
  .filter((route) => route !== '_layout' && !route.startsWith('operator/') && !route.startsWith('gallery'))
  .map((route) => `../app/${route}`);

/** Each route's code is in two files of its own here. */
const filesOfRoute = (route: string) => [`${route}.1.js`, `${route}.2.js`];
/** As Metro does it: the loader is looked up at the moment of the call. */
runtime.__prefetchImport = (route) => void runtime.__loadBundleAsync?.(filesOfRoute(route));

const asked: string[] = [];
let inFlight = 0;
let most = 0;
let missing: string | undefined;
const loader: Loader = (files) => {
  for (const file of typeof files === 'string' ? [files] : files) asked.push(file);
  most = Math.max(most, (inFlight += 1));
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      inFlight -= 1;
      if (asked.at(-1) === missing) reject(new Error('gone'));
      else resolve();
    }, 50);
  });
};

const saveData = (value: boolean | undefined) =>
  Object.defineProperty(navigator, 'connection', {
    value: value === undefined ? undefined : { saveData: value },
    configurable: true,
  });

beforeEach(() => {
  jest.useFakeTimers();
  asked.length = 0;
  inFlight = 0;
  most = 0;
  missing = undefined;
  runtime.__loadBundleAsync = loader;
  runtime.__DEV__ = false;
  saveData(undefined);
});
afterEach(() => {
  jest.useRealTimers();
  runtime.__DEV__ = true;
});

describe('fetching screens ahead (web)', () => {
  it('fetches every screen a reader can walk to, one file at a time, once the first screen has had its time', async () => {
    preloadScreens();
    await jest.advanceTimersByTimeAsync(2000);
    expect(asked).toEqual([]);
    await jest.runAllTimersAsync();
    expect([...asked].sort()).toEqual(readerRoutes.flatMap(filesOfRoute).sort());
    expect(most).toBe(1);
    expect(runtime.__loadBundleAsync).toBe(loader);
  });

  it('asks for nothing more once a file does not arrive', async () => {
    missing = filesOfRoute('../app/(tabs)/explore')[0];
    preloadScreens();
    await jest.runAllTimersAsync();
    expect(asked.at(-1)).toBe(missing);
  });

  it('fetches nothing for a person whose browser saves data', async () => {
    saveData(true);
    preloadScreens();
    await jest.runAllTimersAsync();
    expect(asked).toEqual([]);
  });

  it('fetches nothing under the development server, which would build a bundle for each file', async () => {
    runtime.__DEV__ = true;
    preloadScreens();
    await jest.runAllTimersAsync();
    expect(asked).toEqual([]);
  });

  it('stops when told to', async () => {
    const stop = preloadScreens();
    await jest.advanceTimersByTimeAsync(2600);
    const sofar = asked.length;
    expect(sofar).toBeGreaterThan(0);
    stop();
    await jest.runAllTimersAsync();
    expect(asked).toHaveLength(sofar);
  });
});
