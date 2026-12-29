import { Recorded, recordProgram, type Eyes } from '../production/story/index.js';
import { closeChrome, launchChrome, type ChromeSettings } from './headless-chrome.js';

/** A drawing of ten pictures takes some milliseconds. A program that is still running after this never ends. */
const LONGEST_MS = 5_000;

/**
 * Runs a drawing program that a model wrote (D-526), in a Chrome of its own: it reaches no host, holds no page of ours and no storage, and is
 * closed when the program has run, or has not come to an end. What comes back is read like any other foreign text.
 */
export function makeProgramRecorder(settings: ChromeSettings): Eyes['record'] {
  return async (order) => {
    const browser = await launchChrome(settings);
    try {
      const context = await browser.newContext({ serviceWorkers: 'block', offline: true });
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      const late = new Promise<null>((resolve) => setTimeout(resolve, LONGEST_MS, null).unref());
      const told = await Promise.race([page.evaluate(recordProgram, order).catch(() => null), late]);
      const recorded = Recorded.safeParse(told);
      return recorded.success
        ? recorded.data
        : { kind: 'stopped', why: 'it never comes to an end, or draws no numbers' };
    } finally {
      await closeChrome(browser);
    }
  };
}
