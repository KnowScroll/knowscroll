/**
 * Web (jest-expo/web, jsdom): which screens' code is fetched ahead, and when nothing is. That a fetched screen opens in the
 * real export is checked by the Playwright smoke (`e2e/first-load-smoke.spec.ts`).
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { preloadScreens } from './screen-preload.web';

const fetched: string[] = [];
(globalThis as { __prefetchImport?: (path: string) => void }).__prefetchImport = (path) => fetched.push(path);

/** Every route a reader can walk to: not the root layout (it is the start), nor operator and gallery pages. */
const readerRoutes = readdirSync(join(__dirname, '../app'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx'))
  .map((file) => file.replaceAll('\\', '/').replace(/\.tsx$/u, ''))
  .filter((route) => route !== '_layout' && !route.startsWith('operator/') && !route.startsWith('gallery'))
  .map((route) => `../app/${route}`);

const saveData = (value: boolean | undefined) =>
  Object.defineProperty(navigator, 'connection', {
    value: value === undefined ? undefined : { saveData: value },
    configurable: true,
  });

beforeEach(() => {
  jest.useFakeTimers();
  fetched.length = 0;
  saveData(undefined);
});
afterEach(() => jest.useRealTimers());

describe('fetching screens ahead (web)', () => {
  it('fetches every screen a reader can walk to, and nothing before the first screen has had its time', () => {
    preloadScreens();
    expect(fetched).toEqual([]);
    jest.runAllTimers();
    expect([...fetched].sort()).toEqual([...readerRoutes].sort());
  });

  it('fetches nothing for a person whose browser saves data', () => {
    saveData(true);
    preloadScreens();
    jest.runAllTimers();
    expect(fetched).toEqual([]);
  });

  it('stops when told to', () => {
    const stop = preloadScreens();
    stop();
    jest.runAllTimers();
    expect(fetched).toEqual([]);
  });
});
