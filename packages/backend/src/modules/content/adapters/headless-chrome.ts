import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';

const CLOSE_LIMIT_MS = 5_000;

export interface ChromeSettings {
  /** The Chrome to drive (`KS_LIVE_PICTURE_CHROME_PATH`: `/usr/bin/google-chrome` on dev). */
  readonly chromePath: string;
  /** Start Chrome without its own sandbox. Off unless the server cannot run it otherwise (`KS_LIVE_PICTURE_CHROME_NO_SANDBOX=1`): the network block then stays the boundary. */
  readonly noSandbox?: boolean | undefined;
  readonly args?: readonly string[] | undefined;
}

/**
 * Starts a Chrome that can reach no host. Chrome writes a profile and caches under HOME, and the world's user has a home it may not write
 * (dev's is root's `/srv/knowscroll/dev`), so it gets a fresh one of its own, removed when the browser closes. It is given only that home, the
 * paths it needs and a language: never this process's environment, which holds the provider keys and the database's address.
 */
export async function launchChrome(settings: ChromeSettings): Promise<Browser> {
  const { chromium } = await import('playwright-core');
  const home = await mkdtemp(join(tmpdir(), 'ks-live-chrome-'));
  try {
    const browser = await chromium.launch({
      executablePath: settings.chromePath,
      headless: true,
      // Playwright starts Chrome without its sandbox unless told: this prefers Chrome's own, as the brief says.
      chromiumSandbox: settings.noSandbox !== true,
      timeout: 30_000,
      env: {
        HOME: home,
        XDG_CONFIG_HOME: join(home, '.config'),
        XDG_CACHE_HOME: join(home, '.cache'),
        XDG_DATA_HOME: join(home, '.local', 'share'),
        PATH: process.env['PATH'] ?? '/usr/bin:/bin',
        LANG: 'C.UTF-8',
      },
      args: [
        '--host-resolver-rules=MAP * ~NOTFOUND',
        '--disable-dev-shm-usage',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--mute-audio',
        ...(settings.args ?? []),
      ],
    });
    browser.on('disconnected', () => {
      void rm(home, { recursive: true, force: true });
    });
    return browser;
  } catch (error) {
    await rm(home, { recursive: true, force: true });
    throw error;
  }
}

/** Closes it, and does not wait for ever for a Chrome that no longer answers. */
export async function closeChrome(browser: Browser): Promise<void> {
  const givenUp = new Promise<void>((resolve) => setTimeout(resolve, CLOSE_LIMIT_MS).unref());
  await Promise.race([browser.close().catch(() => undefined), givenUp]);
}
