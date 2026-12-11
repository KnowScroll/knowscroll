import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIVE_PICTURE_KIT_VERSION } from '@knowscroll/scroll-model';
import type { Browser, Frame, Page } from 'playwright-core';
import { clip, type ColourScheme, type Fault, type FaultKind } from '../domain/live-picture/faults.js';
import type { CheckRequest, CheckResult, Shot } from '../production/live-picture/types.js';
import {
  CHECK_ORIGIN,
  FRAME_PATH,
  FRAME_PROBE,
  FRAME_SCRIPT_PATH,
  HOST_HTML,
  HOST_PATH,
  HOST_SCRIPT,
  HOST_SCRIPT_PATH,
  MEASURE,
} from './live-picture-checker-pages.js';

/**
 * The live code checker (#895, D-480): runs a model-written program in a headless Chrome and reports what is wrong with it. The TypeScript port of
 * the round-6 prototype's `check-live.cjs`, made for a server where the program is not trusted.
 *
 * What is the same as the prototype: the program runs at 390 px wide, in light and dark, at every state the picture goes through and at quarter
 * steps between them, and the faults are the prototype's (an error, a text outside the plate, a text under 13 units, a text over a text, a text on
 * a shape or line that is not its own, a drawing that does not change, too few shapes).
 *
 * What is new, and is the point of this file:
 * - **The program runs in the very frame the web ships.** The checker serves the client export's `live-frame.html` and `live-frame.js` (never a
 *   copy), frames the page with `sandbox="allow-scripts"` and the frame's own Content-Security-Policy, and talks to it with the same messages as
 *   the app's host (`ks-hello`, `ks-init`, `ks-state`, ...). A frame whose pen is not the one stored programs are made for is refused.
 * - **No network.** Every request outside the checker's own four files is aborted (one route over every url of the browser context), and Chrome is also started with its
 *   host resolver switched off. Nothing listens on any port: the checker's pages are answered by the route.
 * - **Hard time limits.** Building the drawing must finish within {@link BUILD_LIMIT_MS} and each state change within {@link STATE_LIMIT_MS}.
 *   They are enforced by timers of this process, because a program that never returns also stops the page's own timers: the browser is then
 *   closed, the fault is `timeout`, and the command carries on. A program that loops forever cannot hang the command, and a stored program
 *   has been seen to build and move within the limits.
 * - **A browser for each colour scheme**, closed at the end of its run, whatever happened in it.
 */

/** The longest the program may take to build its drawing, from the frame's `ks-init` to its `ks-ready` (fonts included). */
export const BUILD_LIMIT_MS = 2_000;
/** The longest a state change may take, from the host's send to the program's `onState` having returned (a quarter of a second is what a reader feels as a hitch). */
export const STATE_LIMIT_MS = 250;
/** How long the checker waits for any one thing in a page that is not the program's to blame (a load, a screenshot). */
const PAGE_STEP_MS = 10_000;
/** The hard limit on a state change reaching the program: past it the page is taken to be stuck (the program is looping). */
const STATE_HARD_MS = 1_500;
/** The checker's wait after a state, before it measures: the prototype's 90 ms between steps, and longer on a whole state so an animation settles. */
const SETTLE_STEP_MS = 90;
const SETTLE_WHOLE_MS = 400;
/** The viewport of the prototype's checker: a phone. */
const VIEWPORT = { width: 390, height: 844 } as const;
const SCREENSHOT_SCALE = 1.25;
const SCREENSHOT_QUALITY = 82;
const CLOSE_LIMIT_MS = 5_000;

/**
 * The Content-Security-Policy of the frame page, the same text as `ops/vps/ansible/roles/caddy/files/live-frame-content-security-policy.txt`
 * (the checker's test holds the two together): the policy the program runs under for a reader.
 */
export const FRAME_CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts";
/** The policy of the checker's own host page: its script (and the checker's own waits, which the browser driver evaluates), its style and the one frame. */
const HOST_CONTENT_SECURITY_POLICY = `default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; frame-src ${CHECK_ORIGIN}${FRAME_PATH}; base-uri 'none'; form-action 'none'`;

export interface LiveCheckerSettings {
  /** The Chrome to drive (`KS_LIVE_PICTURE_CHROME_PATH`: `/usr/bin/google-chrome` on dev). */
  readonly chromePath: string;
  /** The folder holding `live-frame.html` and `live-frame.js`: the client export the web serves (`KS_LIVE_PICTURE_FRAME_DIR`). */
  readonly frameDir: string;
  /** Where Patrick Hand and Source Serif 4 are looked for (any depth below it, at most 6 folders deep); the frame dir when not given. */
  readonly fontDir?: string | undefined;
  /** Start Chrome without its own sandbox. Off unless the server cannot run it otherwise (`KS_LIVE_PICTURE_CHROME_NO_SANDBOX=1`): the network block and the frame's sandbox then stay the boundary. */
  readonly noSandbox?: boolean | undefined;
  /** Tests only: run with the pen's fallback fonts when the real ones are not found. */
  readonly allowFallbackFonts?: boolean | undefined;
}

/** The checker cannot run at all: nothing is wrong with a program. `code` is a short word for the operator. */
export class LiveCheckerUnavailable extends Error {
  constructor(
    readonly code: string,
    /** What the browser said, when it said something (a launch failure), for the operator. */
    readonly detail?: string,
  ) {
    super(`live picture checker unavailable: ${code}`);
    this.name = 'LiveCheckerUnavailable';
  }
}

class StepTimeout extends Error {
  constructor() {
    super('step timed out');
    this.name = 'StepTimeout';
  }
}

/** The reader's place at a position among the picture's states (the app's `liveStateAt`, `live-protocol.ts`): a whole number holds a state, a fraction is part-way to the next. */
export function liveStateAt(
  states: readonly Readonly<Record<string, unknown>>[],
  position: number,
): Readonly<Record<string, unknown>> {
  const last = Math.max(0, states.length - 1);
  const pos = Number.isFinite(position) ? Math.min(last, Math.max(0, position)) : 0;
  const beat = Math.min(last, Math.max(0, Math.floor(pos + 1e-6)));
  const current = states[beat] ?? {};
  const next = states[Math.min(last, beat + 1)] ?? current;
  return {
    beat,
    t: Math.round((pos - beat) * 100) / 100,
    beats: states.length,
    upTo: current['upTo'],
    upToNext: next['upTo'],
    lit: current['lit'] ?? [],
    reduced: false,
  };
}

/** The positions the checker visits: every state, and three quarter steps between each pair. */
export function positionsOf(count: number): readonly number[] {
  const out: number[] = [];
  for (let state = 0; state < count; state += 1) {
    out.push(state);
    if (state < count - 1) out.push(state + 0.25, state + 0.5, state + 0.75);
  }
  return out;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves with `work`, or rejects with {@link StepTimeout} when this process's timer says `ms` have passed (a stuck page cannot stop it). */
function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeout()), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Waits for an expression to become true in a page or frame; a page that does not answer ends in a {@link StepTimeout}, whoever's timer fires first. */
async function until(target: Page | Frame, expression: string, ms: number): Promise<void> {
  try {
    await within(ms + 500, target.waitForFunction(expression, undefined, { timeout: ms, polling: 20 }));
  } catch (error) {
    if (error instanceof StepTimeout || (error instanceof Error && error.name === 'TimeoutError'))
      throw new StepTimeout();
    throw error;
  }
}

interface FontFile {
  readonly family: string;
  readonly weight: string;
  readonly data: string;
}

/** Looks for the two faces the pen draws with, by their file names, below `dir` (the client export names them with a hash). */
async function findFonts(dir: string): Promise<readonly FontFile[]> {
  const wanted = [
    { pattern: /^PatrickHand[^/]*\.woff2$/u, family: 'Patrick Hand', weight: '400' },
    { pattern: /^SourceSerif4[^/]*\.woff2$/u, family: 'Source Serif 4', weight: '200 900' },
  ];
  const found = new Map<string, string>();
  const queue: { path: string; depth: number }[] = [{ path: dir, depth: 0 }];
  let seen = 0;
  while (queue.length > 0 && found.size < wanted.length && seen < 20_000) {
    const next = queue.shift() as { path: string; depth: number };
    let entries;
    try {
      entries = await readdir(next.path, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      seen += 1;
      if (entry.isDirectory()) {
        if (next.depth < 6) queue.push({ path: join(next.path, entry.name), depth: next.depth + 1 });
        continue;
      }
      for (const font of wanted)
        if (!found.has(font.family) && font.pattern.test(entry.name))
          found.set(font.family, join(next.path, entry.name));
    }
  }
  const out: FontFile[] = [];
  for (const font of wanted) {
    const path = found.get(font.family);
    if (path !== undefined)
      out.push({ family: font.family, weight: font.weight, data: (await readFile(path)).toString('base64') });
  }
  return out;
}

interface Prepared {
  readonly frameHtml: string;
  readonly frameScript: string;
  readonly fonts: readonly FontFile[];
}

const KIT_VERSION_LINE = /^const KIT_VERSION = '([^']+)';$/mu;

/** `error: <message>` with the line of the program it names, as the prototype said it, so the writer sees the code it must change. */
function errorText(message: string, program: string): string {
  const lines = program.split('\n');
  const text = message.replace(
    /\(program line (\d+)\)/u,
    (found, line: string) => `${found}: ${JSON.stringify((lines[Number(line) - 1] ?? '').trim().slice(0, 120))}`,
  );
  return `error: ${clip(text)}`;
}

const kindOf = (code: string): FaultKind =>
  (['outside', 'small', 'text/text', 'text/shape', 'empty'] as const).find((kind) => kind === code) ?? 'error';

interface Measured {
  readonly out: readonly { readonly k: string; readonly t: string }[];
  readonly sig: number;
}

interface SchemeRun {
  readonly faults: Fault[];
  readonly signatures: Set<number>;
  readonly shots: Shot[];
  height: number | undefined;
  /** Whether the program built and every state was taken: false after a timeout or an error at build. */
  complete: boolean;
}

async function closeBrowser(browser: Browser): Promise<void> {
  await Promise.race([browser.close().catch(() => undefined), sleep(CLOSE_LIMIT_MS)]);
}

export interface LiveProgramChecker {
  /** Runs one program through the checker. Rejects with {@link LiveCheckerUnavailable} only when the checker itself cannot run. */
  readonly check: (request: CheckRequest, signal: AbortSignal) => Promise<CheckResult>;
  /** Starts Chrome and runs a small program of the checker's own through it: say whether the checker can be trusted before any model is asked. */
  readonly preflight: (
    signal: AbortSignal,
  ) => Promise<{ readonly millis: number; readonly fonts: 'real' | 'fallback' }>;
}

/** The checker over the Chrome and the frame files in `settings`. Nothing is read or started until the first check. */
export function makeLiveProgramChecker(settings: LiveCheckerSettings): LiveProgramChecker {
  let prepared: Promise<Prepared> | undefined;

  const prepare = (): Promise<Prepared> => {
    prepared ??= (async (): Promise<Prepared> => {
      try {
        await access(settings.chromePath);
      } catch {
        throw new LiveCheckerUnavailable('chrome_missing');
      }
      let frameHtml: string;
      let frameScript: string;
      try {
        frameHtml = await readFile(join(settings.frameDir, 'live-frame.html'), 'utf8');
        frameScript = await readFile(join(settings.frameDir, 'live-frame.js'), 'utf8');
      } catch {
        throw new LiveCheckerUnavailable('frame_missing');
      }
      // The pen programs are stored under: a frame that carries another one would run programs it was not checked against.
      if (KIT_VERSION_LINE.exec(frameScript)?.[1] !== LIVE_PICTURE_KIT_VERSION)
        throw new LiveCheckerUnavailable('frame_pen_mismatch');
      const fonts = await findFonts(settings.fontDir ?? settings.frameDir);
      if (fonts.length < 2 && settings.allowFallbackFonts !== true) throw new LiveCheckerUnavailable('fonts_missing');
      return { frameHtml, frameScript, fonts };
    })();
    // A failed preparation is tried again by the next call (a file may arrive), not remembered.
    prepared.catch(() => {
      prepared = undefined;
    });
    return prepared;
  };

  /**
   * Chrome writes a profile and caches under HOME, and the world's user has a home it may not write (dev's is root's
   * `/srv/knowscroll/dev`), so it gets a fresh one of its own, removed when the browser closes. It is given only that home, the
   * paths it needs and a language: never this process's environment, which holds the provider keys and the database's address.
   */
  const launch = async (): Promise<Browser> => {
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
        ],
      });
      browser.on('disconnected', () => {
        void rm(home, { recursive: true, force: true });
      });
      return browser;
    } catch (error) {
      await rm(home, { recursive: true, force: true });
      // The first line of Chrome's own complaint says why (a home it cannot write, a missing library); it holds no secret.
      const why = error instanceof Error ? (error.message.split('\n').find((line) => line.trim() !== '') ?? '') : '';
      throw new LiveCheckerUnavailable('chrome_launch_failed', why.slice(0, 300));
    }
  };

  async function runScheme(
    scheme: ColourScheme,
    request: CheckRequest,
    files: Prepared,
    signal: AbortSignal,
  ): Promise<SchemeRun> {
    const run: SchemeRun = { faults: [], signatures: new Set(), shots: [], height: undefined, complete: false };
    const add = (kind: FaultKind, text: string, state?: number, offset?: number): void => {
      run.faults.push({
        kind,
        text,
        scheme,
        ...(state === undefined ? {} : { place: { state, offset: offset ?? 0 } }),
      });
    };
    const browser = await launch();
    try {
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: SCREENSHOT_SCALE,
        colorScheme: scheme,
        serviceWorkers: 'block',
        acceptDownloads: false,
      });
      const blocked = new Set<string>();
      const init = {
        kitVersion: LIVE_PICTURE_KIT_VERSION,
        program: request.program,
        dark: scheme === 'dark',
        seed: request.seed,
        fonts: files.fonts,
      };
      // Every request is answered here or refused: nothing reaches a network, whatever the program or the page tries.
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const page = url.origin === CHECK_ORIGIN ? url.pathname : undefined;
        const html = (body: string, policy: string) =>
          route.fulfill({
            status: 200,
            headers: {
              'content-type': 'text/html; charset=utf-8',
              'content-security-policy': policy,
              'x-content-type-options': 'nosniff',
            },
            body,
          });
        const script = (body: string) =>
          route.fulfill({
            status: 200,
            headers: { 'content-type': 'text/javascript; charset=utf-8', 'x-content-type-options': 'nosniff' },
            body,
          });
        if (page === HOST_PATH) return html(HOST_HTML, HOST_CONTENT_SECURITY_POLICY);
        if (page === HOST_SCRIPT_PATH) return script(`window.__KS_INIT = ${JSON.stringify(init)};\n${HOST_SCRIPT}`);
        if (page === FRAME_PATH) return html(files.frameHtml, FRAME_CONTENT_SECURITY_POLICY);
        if (page === FRAME_SCRIPT_PATH) return script(files.frameScript);
        if (page === '/favicon.ico') return route.fulfill({ status: 204 });
        blocked.add(page === undefined ? url.host : `${url.host}${page}`.slice(0, 80));
        return route.abort('blockedbyclient');
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // A request the route refused is reported by the route (`network`), not twice.
        if (message.type() === 'error' && !/Failed to load resource/u.test(message.text())) errors.push(message.text());
      });
      let crashed = false;
      page.on('crash', () => {
        crashed = true;
      });
      const finish = (): void => {
        for (const url of blocked)
          add('network', `network: the program asked for ${url}, and the page is not allowed any request`);
        for (const message of new Set(errors)) add('error', errorText(String(message).slice(0, 240), request.program));
      };

      try {
        await within(PAGE_STEP_MS, page.goto(`${CHECK_ORIGIN}${HOST_PATH}`, { waitUntil: 'domcontentloaded' }));
        await until(page, 'window.__ks && window.__ks.hello !== null', PAGE_STEP_MS);
        if (await within(PAGE_STEP_MS, page.evaluate<boolean>('window.__ks.kitMismatch')))
          throw new LiveCheckerUnavailable('frame_pen_mismatch');
        try {
          await until(page, 'window.__ks.ready || window.__ks.errors.length > 0', BUILD_LIMIT_MS);
        } catch (error) {
          if (!(error instanceof StepTimeout)) throw error;
          add(
            'timeout',
            `timeout: the program did not finish building its drawing within ${String(BUILD_LIMIT_MS / 1000)} seconds`,
          );
          return run;
        }
        const shared = await within(
          PAGE_STEP_MS,
          page.evaluate<{ ready: boolean; size: number | null; errors: string[] }>(
            '({ ready: window.__ks.ready, size: window.__ks.size, errors: window.__ks.errors })',
          ),
        );
        shared.errors.forEach((message) => errors.push(message));
        if (!shared.ready) return run;
        run.height = shared.size ?? undefined;
        const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
        if (frame === undefined) {
          add('frame', 'frame: the picture drew no frame');
          return run;
        }
        await within(PAGE_STEP_MS, frame.evaluate(FRAME_PROBE));

        let sent = 0;
        for (const position of positionsOf(request.states.length)) {
          if (signal.aborted) throw new Error('aborted');
          const state = Math.floor(position + 1e-9);
          const offset = Math.round((position - state) * 100) / 100;
          const whole = offset === 0;
          sent += 1;
          await within(
            PAGE_STEP_MS,
            page.evaluate(`window.__send(${JSON.stringify(liveStateAt(request.states, position))})`),
          );
          try {
            await until(page, `window.__ks.probes >= ${String(sent)}`, STATE_HARD_MS);
          } catch (error) {
            if (!(error instanceof StepTimeout)) throw error;
            add(
              'timeout',
              'timeout: the program did not take a change of state in time (does it loop?)',
              state,
              offset,
            );
            return run;
          }
          const took = await within(PAGE_STEP_MS, page.evaluate<number>('window.__ks.tookMs'));
          if (took > STATE_LIMIT_MS)
            add(
              'timeout',
              `timeout: the program took ${String(Math.round(took))} ms to take a change of state (the limit is ${String(STATE_LIMIT_MS)} ms)`,
              state,
              offset,
            );
          await sleep(whole ? SETTLE_WHOLE_MS : SETTLE_STEP_MS);
          const measured = await within(PAGE_STEP_MS, frame.evaluate<Measured>(MEASURE));
          for (const found of measured.out) add(kindOf(found.k), found.t, state, offset);
          if (whole) {
            run.signatures.add(measured.sig);
            if (scheme === 'light' && request.shots) {
              const bytes = await within(
                PAGE_STEP_MS,
                page.locator('iframe').screenshot({ type: 'jpeg', quality: SCREENSHOT_QUALITY }),
              );
              run.shots.push({ state, mediaType: 'image/jpeg', bytes: new Uint8Array(bytes) });
            }
          }
        }
        const after = await within(PAGE_STEP_MS, page.evaluate<string[]>('window.__ks.errors'));
        after.forEach((message) => errors.push(message));
        if (crashed) add('frame', 'frame: the page crashed while the program ran');
        run.complete = true;
        return run;
      } catch (error) {
        if (error instanceof LiveCheckerUnavailable) throw error;
        if (signal.aborted) throw error;
        if (error instanceof StepTimeout)
          add('timeout', 'timeout: the page stopped answering while the program ran (does it loop?)');
        else
          add(
            'frame',
            `frame: the checker could not read the picture (${clip(error instanceof Error ? error.message : 'error', 80)})`,
          );
        return run;
      } finally {
        finish();
      }
    } finally {
      await closeBrowser(browser);
    }
  }

  const check = async (request: CheckRequest, signal: AbortSignal): Promise<CheckResult> => {
    const started = Date.now();
    const files = await prepare();
    const light = await runScheme('light', request, files, signal);
    // A program that did not build or move in the light scheme would not in the dark: the second run would only repeat the wait.
    const dark = light.complete ? await runScheme('dark', request, files, signal) : undefined;
    const faults = [...light.faults, ...(dark?.faults ?? [])];
    if (light.complete && request.states.length > 1 && light.signatures.size <= 1)
      faults.push({ kind: 'static', text: 'static: the drawing is the same at every paragraph' });
    const seen = new Set<string>();
    const unique = faults.filter((fault) => {
      const key = `${fault.scheme ?? ''}|${String(fault.place?.state ?? '')}|${String(fault.place?.offset ?? '')}|${fault.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      faults: unique,
      height: light.height,
      shots: light.shots,
      fonts: files.fonts.length >= 2 ? 'real' : 'fallback',
      millis: Date.now() - started,
      schemes: dark === undefined ? ['light'] : ['light', 'dark'],
    };
  };

  const preflight: LiveProgramChecker['preflight'] = async (signal) => {
    const result = await check(
      {
        program: PREFLIGHT_PROGRAM,
        states: [{ upTo: 1 }, { upTo: 2 }],
        seed: 'preflight',
        shots: false,
      },
      signal,
    );
    const hard = result.faults.filter((fault) => ['error', 'timeout', 'network', 'frame'].includes(fault.kind));
    if (hard.length > 0) throw new LiveCheckerUnavailable(`preflight_failed:${hard[0]?.kind ?? 'unknown'}`);
    return { millis: result.millis, fonts: result.fonts };
  };

  return { check, preflight };
}

/** The checker's own small program for the preflight: two shapes, two labels, and a state that follows the reader. */
const PREFLIGHT_PROGRAM = `const P = kit.pen;
const a = kit.part('a', { d: P.rect(40, 60, 120, 70, 6) });
const b = kit.part('b', { d: P.circle(250, 100, 40) });
[a, b].forEach((p) => kit.blockPart(p));
const la = kit.label(a, 'First', { sides: ['below'] });
const lb = kit.label(b, 'Second', { sides: ['below'] });
kit.finish(240);
onState((s) => {
  kit.follow(s, [{ id: 'a', part: a, label: la }, { id: 'b', part: b, label: lb }]);
  setNow('ready');
});`;
