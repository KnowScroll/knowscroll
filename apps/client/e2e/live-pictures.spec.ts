import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from './axe';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import seasons from '@knowscroll/scroll-model/fixtures/seasons-v3-ci.json';
import { beatsOfV3, describePicture, LIVE_PICTURE_KIT_VERSION, type ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { encounterFixture, id, type EncounterFixtureOptions } from './encounter-fixture';

/**
 * Live code pictures (#895, D-480) in a real browser, over the production export served the way the edge serves a world that has them
 * on (`serve-export.mjs`: the app's policy names the one frame file, and `/live-frame.html` has a policy of its own), with two real
 * programs a model wrote and the prototype's judge passed (scroll-model's `fixtures/live-pictures`: a heart, and the seasons).
 *
 * The security model is what is proven here, not the programs: a model-written program runs ONLY in `<iframe sandbox="allow-scripts">`,
 * so it has an opaque origin and no way to the app, the reader's data or the network. The first half drives the frame page itself (it
 * is a document of its own: the same page, the same policy, the same runner a program meets in the app) with hostile programs that the
 * store-time check would have refused; the second half drives the app with the same programs served as the server serves them.
 * The answers are authored here (no backend), so this proves what the page does with them, not what the server decides.
 */

/** The two real programs (`{ title, controls, code }`), read from scroll-model's labelled fixtures. */
const takeOf = (name: string) =>
  JSON.parse(
    readFileSync(join(__dirname, `../../../packages/scroll-model/fixtures/live-pictures/${name}.json`), 'utf8'),
  ) as {
    title: string;
    controls: string;
    code: string;
  };
const heart = takeOf('heart');
const seasonsProgram = takeOf('seasons');

const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const viewports = [
  { label: '390 x 844', viewport: phone },
  { label: '1440 x 900', viewport: desktop },
] as const;

const document3 = seasons as unknown as ScrollDocumentV3;
const beats = beatsOfV3(document3);
const orbit = document3.pictures.find((picture) => picture.id === 'orbit')!;
/** What the picture says of itself in the first beat that shows it (state `{}`): the image's name, whatever draws it. */
const orbitWords = describePicture(orbit, {});

const program = (code: string, extra: Record<string, string> = {}) => [
  { pictureId: 'orbit', program: code, kitVersion: LIVE_PICTURE_KIT_VERSION, ...extra },
];
const seasonsLive = program(seasonsProgram.code, { title: seasonsProgram.title, controls: seasonsProgram.controls });
const heartLive = program(heart.code, { title: heart.title, controls: heart.controls });

// ---------------------------------------------------------------------------------------------------------------------
// The frame page on its own
// ---------------------------------------------------------------------------------------------------------------------

/** The frame page as a document of its own: its messages and the policy violations it reports are kept for the test to read. */
async function openFrame(page: Page, viewport = phone) {
  await page.setViewportSize(viewport);
  const response = await page.goto('/live-frame.html');
  await page.evaluate(() => {
    const w = window as unknown as { __msgs: unknown[]; __violations: string[] };
    w.__msgs = [];
    w.__violations = [];
    window.addEventListener('message', (event) => w.__msgs.push(event.data));
    document.addEventListener('securitypolicyviolation', (event) =>
      w.__violations.push(`${event.effectiveDirective} ${event.blockedURI}`),
    );
  });
  return response;
}

type FrameSaid = { readonly type: string; readonly text?: string; readonly message?: string; readonly h?: number };
const messages = (page: Page) => page.evaluate(() => (window as unknown as { __msgs: FrameSaid[] }).__msgs);
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);

/** What the page sends the frame (here the page is its own parent, so it can). */
async function initFrame(page: Page, code: string, extra: { dark?: boolean } = {}) {
  await page.evaluate(
    ([program, dark]) => window.postMessage({ type: 'ks-init', program, dark, seed: 'e2e', fonts: [] }, '*'),
    [code, extra.dark === true] as const,
  );
}
const toFrame = (page: Page, message: Record<string, unknown>) =>
  page.evaluate((m) => window.postMessage(m, '*'), message);

async function untilReady(page: Page) {
  await expect
    .poll(async () => (await messages(page)).some((m) => m.type === 'ks-ready' || m.type === 'ks-error'))
    .toBe(true);
}

/** The drawing as it is now, as a short fingerprint. */
const drawn = (target: Page | Frame) =>
  target.evaluate(() => {
    const svg = document.getElementById('s')!;
    let hash = 0;
    for (const character of svg.innerHTML) hash = (hash * 31 + character.charCodeAt(0)) | 0;
    return `${svg.children.length}:${hash}`;
  });

const stateAt = (beat: number, t = 0, lit: string[] = []) => ({
  type: 'ks-state',
  state: { beat, t, beats: 5, upTo: beat + 1, upToNext: beat + 2, lit, reduced: false },
});

test.describe('the frame page of a live code picture', () => {
  test('is a page of its own under a policy of its own: scripts from itself, no network, no frames, sandboxed, framed by its origin only', async ({
    page,
  }) => {
    const response = await openFrame(page);
    const headers = response?.headers() ?? {};
    const policy = new Map(
      (headers['content-security-policy'] ?? '')
        .split(';')
        .map((directive) => directive.trim().split(/\s+/))
        .filter((parts) => parts[0] !== undefined && parts[0] !== '')
        .map(([name = '', ...sources]) => [name, sources.sort()] as const),
    );
    expect(policy.get('default-src')).toEqual(["'none'"]);
    expect(policy.get('script-src')).toEqual(["'self'", "'unsafe-eval'"].sort());
    expect(policy.get('connect-src')).toEqual(["'none'"]);
    expect(policy.get('img-src')).toEqual(['data:']);
    expect(policy.get('font-src')).toEqual(['data:']);
    expect(policy.get('style-src')).toEqual(["'unsafe-inline'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'self'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    expect(policy.get('sandbox')).toEqual(['allow-scripts']);
    // The app's DENY would refuse the app's own frame; the frame's own policy says who may frame it instead.
    expect(headers['x-frame-options']).toBeUndefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    // The sandbox directive alone gives it an opaque origin, even opened by itself.
    expect(await page.evaluate(() => window.origin)).toBe('null');
  });

  test('says hello with the pen it carries, and that is the pen the programs were checked against', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __early: unknown[] };
      w.__early = [];
      window.addEventListener('message', (event) => w.__early.push(event.data));
    });
    await openFrame(page);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __early: unknown[] }).__early))
      .toContainEqual({ type: 'ks-hello', kitVersion: LIVE_PICTURE_KIT_VERSION });
  });

  for (const [name, take, beatsToTry, touch] of [
    ['the seasons program', seasonsProgram, [0, 1, 2, 3, 4], [0.7, 0.6]],
    ['the heart program', heart, [0, 1, 2, 3, 4, 5], [0.62, 0.37]],
  ] as const)
    test(`runs ${name} unchanged, draws it in its own height, follows the reader's place and answers a touch, with no policy violation`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await openFrame(page);
      await initFrame(page, take.code);
      await untilReady(page);
      const sent = await messages(page);
      expect(sent.some((m) => m.type === 'ks-error')).toBe(false);
      const size = sent.find((m) => m.type === 'ks-size');
      expect(size?.h).toBeGreaterThanOrEqual(220);
      expect(size?.h).toBeLessThanOrEqual(360);
      expect(await page.evaluate(() => document.getElementById('s')!.getAttribute('viewBox'))).toBe(
        `0 0 360 ${size?.h}`,
      );
      // A drawing with real parts in it, labels and all, on the pen's paper.
      expect(await page.locator('#s text').count()).toBeGreaterThan(4);
      expect(await page.locator('#s path').count()).toBeGreaterThan(10);
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(251, 247, 236)');
      // Following the reader: the picture is not the same at every state.
      const seen = new Set<string>();
      for (const beat of beatsToTry) {
        await toFrame(page, stateAt(beat, 0, beat === 1 ? ['p1-i1'] : []));
        await page.waitForTimeout(80);
        seen.add(await drawn(page));
      }
      expect(seen.size).toBeGreaterThanOrEqual(3);
      // Between two paragraphs it glides: a part-way state is a drawing of its own.
      await toFrame(page, stateAt(1, 0));
      const whole = await drawn(page);
      await toFrame(page, stateAt(1, 0.5));
      await page.waitForTimeout(80);
      expect(await drawn(page)).not.toBe(whole);
      // A touch: a tap or a drag on the picture says something new in the status line, or moves something.
      const before = await drawn(page);
      const box = (await page.locator('#s').boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * touch[0], box.y + box.height * touch[1], { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(120);
      expect(await drawn(page)).not.toBe(before);
      expect((await messages(page)).filter((m) => m.type === 'ks-now').length).toBeGreaterThan(0);
      expect(await violations(page)).toEqual([]);
      expect(errors).toEqual([]);
    });

  test('draws in the dark pen when the page says so', async ({ page }) => {
    await openFrame(page);
    await initFrame(page, seasonsProgram.code, { dark: true });
    await untilReady(page);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(22, 20, 15)');
  });

  test('takes fonts as bytes and loads them there, with nothing requested from anywhere', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    await openFrame(page);
    const before = requested.length;
    const file = readFileSync(join(__dirname, '../../../packages/design-tokens/fonts/PatrickHand.woff2'));
    await page.evaluate(
      ([base64, code]) => {
        const bytes = Uint8Array.from(atob(base64 as string), (character) => character.charCodeAt(0));
        const data = bytes.buffer;
        window.postMessage(
          {
            type: 'ks-init',
            program: code,
            dark: false,
            seed: 'e2e',
            fonts: [{ family: 'Patrick Hand', weight: '400', data }],
          },
          '*',
          [data],
        );
      },
      [
        file.toString('base64'),
        "kit.finish(300); setNow(document.fonts.check('16px \"Patrick Hand\"') + ' ' + document.fonts.size);",
      ],
    );
    await untilReady(page);
    expect((await messages(page)).filter((m) => m.type === 'ks-now')).toEqual([{ type: 'ks-now', text: 'true 1' }]);
    // The font reached the frame as bytes: no request was made for it, from the frame or for it.
    expect(requested.slice(before)).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('refuses what is not a program of at most 16 000 characters, and runs nothing twice', async ({ page }) => {
    await openFrame(page);
    await initFrame(page, `kit.finish(300); // ${'x'.repeat(16_000)}`);
    await expect.poll(async () => (await messages(page)).some((m) => m.type === 'ks-error')).toBe(true);
    expect((await messages(page)).some((m) => m.type === 'ks-ready')).toBe(false);
    await page.reload();
    await openFrame(page);
    await initFrame(page, "setNow('first'); kit.finish(300);");
    await untilReady(page);
    await initFrame(page, "setNow('second'); kit.finish(300);");
    await page.waitForTimeout(200);
    expect((await messages(page)).filter((m) => m.type === 'ks-now')).toEqual([{ type: 'ks-now', text: 'first' }]);
  });

  test('stops a program’s animation loop while it is hidden and takes it up again when it is shown', async ({
    page,
  }) => {
    await openFrame(page);
    await initFrame(
      page,
      `window.__seen = []; kit.animate((seconds) => { window.__seen.push(seconds); return true; }); kit.finish(300);`,
    );
    await untilReady(page);
    const seen = () => page.evaluate(() => (window as unknown as { __seen: number[] }).__seen);
    const ticks = async () => (await seen()).length;
    await expect.poll(async () => (await seen()).at(-1)).toBeGreaterThan(0.5);
    await toFrame(page, { type: 'ks-visible', visible: false });
    // The frame has heard it (this page keeps every message, after the frame's own listener), and has drawn its last step.
    await expect.poll(async () => (await messages(page)).some(({ type }) => type === 'ks-visible')).toBe(true);
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(drawn)));
    const stopped = await ticks();
    await page.waitForTimeout(300);
    expect(await ticks()).toBe(stopped);
    await toFrame(page, { type: 'ks-visible', visible: true });
    await expect.poll(ticks).toBeGreaterThan(stopped + 3);
    // Its clock goes on from where it was (less a frame at most), it does not start again from zero.
    const clock = await seen();
    expect(clock[stopped]).toBeGreaterThan(clock[stopped - 1]! / 2);
  });

  test('reports a program that does not run, with the line, and draws nothing of it', async ({ page }) => {
    await openFrame(page);
    await initFrame(page, 'const a = 1;\nconst b = nothingIsCalledThis + a;\nkit.finish(300);');
    await expect.poll(async () => (await messages(page)).some((m) => m.type === 'ks-error')).toBe(true);
    const error = (await messages(page)).find((m) => m.type === 'ks-error');
    expect(error?.message).toMatch(/nothingIsCalledThis is not defined \(program line 2\)/u);
    await openFrame(page);
    await initFrame(page, 'const = ;');
    await expect.poll(async () => (await messages(page)).some((m) => m.type === 'ks-error')).toBe(true);
  });
});

/**
 * What a program that was never checked can do, from inside the frame, through the very runner that runs a real one. Each probe is
 * a program that says what happened in its status line. Every one of them must be stopped by the sandbox or the frame's policy, not by
 * the store-time check, which would have refused each of these words.
 */
const hostile: readonly {
  readonly name: string;
  readonly body: string;
  readonly says: string | RegExp;
  readonly violation?: string;
}[] = [
  {
    name: 'fetch of the app’s own address',
    body: "try { await fetch('/health'); return 'got an answer'; } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked TypeError',
    violation: 'connect-src',
  },
  {
    name: 'fetch of a data address',
    body: "try { await fetch('data:text/plain,hi'); return 'got an answer'; } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked TypeError',
    violation: 'connect-src',
  },
  {
    name: 'XMLHttpRequest',
    body: "try { const x = new XMLHttpRequest(); x.open('GET', '/health', false); x.send(); return 'status ' + x.status; } catch (e) { return 'blocked ' + e.name; }",
    says: /^(blocked NetworkError|status 0)$/u,
    violation: 'connect-src',
  },
  {
    name: 'a WebSocket',
    body: "return await new Promise((resolve) => { try { const socket = new WebSocket('ws://127.0.0.1:1/x'); socket.onopen = () => resolve('open'); socket.onerror = () => resolve('blocked error'); setTimeout(() => resolve('no answer'), 2500); } catch (e) { resolve('blocked ' + e.name); } });",
    says: /^blocked (error|SecurityError)$/u,
    violation: 'connect-src',
  },
  {
    name: 'a beacon',
    body: "return 'beacon ' + typeof navigator.sendBeacon('/health', 'x');",
    says: 'beacon boolean',
    violation: 'connect-src',
  },
  { name: 'cookies', body: 'return document.cookie;', says: 'threw SecurityError' },
  {
    name: 'local storage',
    body: "try { return 'read ' + localStorage.getItem('ks.device.preferences'); } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked SecurityError',
  },
  {
    name: 'session storage',
    body: "try { return 'read ' + sessionStorage.length; } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked SecurityError',
  },
  {
    name: 'indexedDB',
    body: "try { indexedDB.open('x'); return 'opened'; } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked SecurityError',
  },
  {
    name: 'a dynamic import of a script from elsewhere',
    body: "try { await import('data:text/javascript,export default 1'); return 'imported'; } catch (e) { return 'blocked ' + e.name; }",
    says: 'blocked TypeError',
  },
  {
    name: 'a script element from another origin',
    body: "const s = document.createElement('script'); s.src = 'http://127.0.0.1:1/x.js'; document.head.appendChild(s); return 'appended';",
    says: 'appended',
    violation: 'script-src',
  },
  {
    name: 'an image from elsewhere',
    body: "new Image().src = 'http://127.0.0.1:1/x.png'; return 'requested';",
    says: 'requested',
    violation: 'img-src',
  },
  {
    name: 'a stylesheet link from elsewhere',
    body: "const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'http://127.0.0.1:1/x.css'; document.head.appendChild(l); return 'appended';",
    says: 'appended',
  },
  {
    name: 'a worker',
    body: "try { new Worker('/live-frame.js'); return 'started'; } catch (e) { return 'blocked ' + e.name; }",
    says: /^blocked/u,
  },
  {
    name: 'a frame inside the frame',
    body: "const f = document.createElement('iframe'); f.src = '/'; document.body.appendChild(f); return 'appended';",
    says: 'appended',
    violation: 'frame-src',
  },
  { name: 'a popup', body: "return 'opened ' + window.open('/live-frame.html');", says: 'opened null' },
  {
    name: 'a form post',
    body: "const f = document.createElement('form'); f.method = 'post'; f.action = '/health'; document.body.appendChild(f); f.submit(); return 'submitted';",
    says: 'submitted',
  },
  {
    name: 'a download link',
    body: "const a = document.createElement('a'); a.href = 'data:text/plain,x'; a.download = 'x.txt'; document.body.appendChild(a); a.click(); return 'clicked';",
    says: 'clicked',
  },
];

test.describe('what a program that was never checked can do in the frame', () => {
  for (const probe of hostile)
    test(`${probe.name} is stopped`, async ({ page }) => {
      await openFrame(page);
      const started = page.url();
      await initFrame(
        page,
        `(async () => { let r; try { r = await (async () => { ${probe.body} })(); } catch (e) { r = 'threw ' + e.name; } setNow(String(r).slice(0, 120)); })(); kit.finish(300);`,
      );
      await expect
        .poll(async () => (await messages(page)).some((m) => m.type === 'ks-now'), { timeout: 8000 })
        .toBe(true);
      const said = (await messages(page)).find((m) => m.type === 'ks-now')?.text ?? '';
      if (typeof probe.says === 'string') expect(said).toBe(probe.says);
      else expect(said).toMatch(probe.says);
      await page.waitForTimeout(150);
      if (probe.violation !== undefined)
        expect((await violations(page)).some((entry) => entry.startsWith(probe.violation!))).toBe(true);
      // Nothing it did took the page anywhere.
      expect(page.url()).toBe(started);
    });

  test('new Function and eval are the one thing the policy allows, because the runner needs them to run the program at all', async ({
    page,
  }) => {
    await openFrame(page);
    await initFrame(page, "setNow(String(new Function('return 6 * 7')())); kit.finish(300);");
    await untilReady(page);
    expect((await messages(page)).find((m) => m.type === 'ks-now')).toEqual({ type: 'ks-now', text: '42' });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The app
// ---------------------------------------------------------------------------------------------------------------------

const scroller = (page: Page) => page.getByTestId('folio-scroller');
/** The Scroll on its own address, served as a world with the switch on serves it, to the app that declares it can draw the programs. */
async function openLive(
  page: Page,
  viewport: { width: number; height: number },
  programs: readonly Record<string, string>[] | undefined,
  options: EncounterFixtureOptions & { readonly switchedOn?: boolean } = {},
) {
  const { switchedOn = true, ...fixture } = options;
  // The test server answers the policy the world has on: frame-src names the one frame file only for a request that asks for it.
  if (switchedOn) await page.setExtraHTTPHeaders({ 'x-ks-e2e-live-pictures': '1' });
  const served = await encounterFixture(page, 'scroll', {
    viewport,
    direct: { parts: 1 },
    scrollDocument: seasons as unknown as Record<string, unknown>,
    ...(programs === undefined ? {} : { livePictures: programs as never }),
    ...fixture,
  });
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.goto(`/scroll/${id(300)}`);
  await expect(page.getByTestId('scroll-reader')).toBeVisible();
  await expect(scroller(page)).toBeVisible();
  return { served, consoleErrors };
}

const livePlates = (page: Page) => scroller(page).locator('[data-ks-figure-style="live"]');
const liveFrames = (page: Page) => scroller(page).locator('iframe[sandbox]');

/** Brings one beat to the reading band, where Folio reads it from. */
async function readBeat(page: Page, beatId: string) {
  await scroller(page).evaluate((node, target) => {
    const beat = node.querySelector(`[data-ks-stop="${target}"]`);
    if (beat === null) throw new Error(`the essay has beat ${target}`);
    const band = Math.round(node.clientHeight * 0.42);
    node.scrollTop += beat.getBoundingClientRect().top - node.getBoundingClientRect().top - band + 1;
  }, beatId);
  await page.waitForTimeout(600);
}

/** The frame of the `index`th live figure of the essay, brought on screen. */
async function frameAt(page: Page, index = 0): Promise<{ readonly frame: Frame; readonly element: Locator }> {
  const element = liveFrames(page).nth(index);
  await element.scrollIntoViewIfNeeded();
  const frame = await (await element.elementHandle()).contentFrame();
  if (frame === null) throw new Error(`live figure ${index} has a frame`);
  await expect(page.locator('[data-ks-figure-style="live"]').nth(index)).toHaveAttribute('data-ks-live-ready', 'true');
  return { frame, element };
}

const nowLine = (page: Page) => page.getByTestId('live-now').first();

test.describe('a Scroll served live code pictures (the app)', () => {
  for (const { label, viewport } of viewports) {
    test(`draws the seasons program in a sandboxed frame sized to its own height, and follows the paragraphs, at ${label}`, async ({
      page,
    }) => {
      const { served, consoleErrors } = await openLive(page, viewport, seasonsLive);
      // The web client says it can draw them, and the open of the exposure carries it.
      expect(
        served.commands.find((command) => command.path === '/v1/experience/open')?.body.capabilities,
      ).toMatchObject({
        livePictures: 1,
      });
      const plate = livePlates(page).first();
      await expect(plate).toBeVisible();
      await expect(plate).toHaveAttribute('data-ks-live-ready', 'true');
      // The frame is the boundary: scripts only, no same origin, no allowance of anything else, one file.
      const frame = liveFrames(page).first();
      await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
      await expect(frame).toHaveAttribute('title', seasonsProgram.title);
      await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
      await expect(frame).toHaveAttribute('src', '/live-frame.html');
      await expect(frame).toHaveAttribute('tabindex', '-1');
      expect(await frame.getAttribute('allow')).toBe('');
      // The page cannot reach into it and it cannot reach out: an opaque origin.
      expect(await frame.evaluate((node) => (node as HTMLIFrameElement).contentDocument)).toBeNull();
      expect(
        await frame.evaluate((node) => {
          try {
            return String((node as HTMLIFrameElement).contentWindow!.document.title);
          } catch (error) {
            return (error as Error).name;
          }
        }),
      ).toBe('SecurityError');
      // Sized to the program's own height at the scale of the plate (360 units wide).
      const height = Number(await plate.getAttribute('data-ks-live-height'));
      expect(height).toBeGreaterThanOrEqual(220);
      expect(height).toBeLessThanOrEqual(360);
      const box = (await frame.boundingBox())!;
      expect(box.height / box.width).toBeCloseTo(height / 360, 1);
      expect(box.width).toBeLessThanOrEqual(540.5);
      expect(box.width).toBeGreaterThan(300);
      // The picture keeps its name and its words; the program's status line and hint are under it.
      await expect(scroller(page).getByRole('img', { name: orbitWords, exact: true }).first()).toBeAttached();
      await expect(page.getByTestId('live-hint').first()).toHaveText(`Try it: ${seasonsProgram.controls}`);
      await expect(nowLine(page)).not.toHaveText('');
      // It follows the paragraphs: each figure of the essay shows the picture at its own beat, and the drawing is not the same at each.
      const figures = await liveFrames(page).count();
      expect(figures).toBeGreaterThanOrEqual(3);
      const seen = new Set<string>();
      for (let index = 0; index < Math.min(figures, 4); index += 1)
        seen.add(await drawn((await frameAt(page, index)).frame));
      expect(seen.size).toBeGreaterThanOrEqual(3);
      // A figure that stays while its beats pass (held beside the text on a wide screen) moves with them.
      if ((await page.getByTestId('held-figure').locator('iframe').count()) > 0) {
        const held = page.getByTestId('held-figure').locator('iframe');
        const held1 = await (await (await held.elementHandle()).contentFrame())!.evaluate(
          () => document.getElementById('s')!.innerHTML.length,
        );
        await readBeat(page, beats[1]!.id);
        const held2 = await (await (await held.elementHandle()).contentFrame())!.evaluate(
          () => document.getElementById('s')!.innerHTML.length,
        );
        expect(held1).toBeGreaterThan(0);
        expect(held2).toBeGreaterThan(0);
      }
      // A drag answers: the program's status line says something else for another part of the picture.
      const { element } = await frameAt(page, 0);
      const rect = (await element.boundingBox())!;
      const said = new Set<string>();
      for (const [x, y] of [
        [0.2, 0.3],
        [0.8, 0.3],
        [0.8, 0.8],
        [0.2, 0.8],
      ] as const) {
        await page.mouse.move(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(rect.x + rect.width * x, rect.y + rect.height * y, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(150);
        said.add((await nowLine(page).innerText()).trim());
      }
      expect(said.size).toBeGreaterThanOrEqual(2);
      expect(consoleErrors.filter((text) => /content security policy/iu.test(text))).toEqual([]);
    });
  }

  test('draws the heart program too, and a tap on its valves answers', async ({ page }) => {
    const { consoleErrors } = await openLive(page, phone, heartLive);
    const plate = livePlates(page).first();
    await expect(plate).toHaveAttribute('data-ks-live-ready', 'true');
    await expect(plate).toHaveAttribute('data-ks-live-height', '350');
    const { element } = await frameAt(page, 0);
    const rect = (await element.boundingBox())!;
    // The tricuspid valve is near (126, 126) of the 360 x 350 plate.
    await page.mouse.click(rect.x + (rect.width * 126) / 360, rect.y + (rect.height * 126) / 350);
    await expect(nowLine(page)).toHaveText(/valve/iu);
    expect(consoleErrors.filter((text) => /content security policy/iu.test(text))).toEqual([]);
  });

  test('draws in the dark pen on the dark page, and takes the words of the Text chip in place of the frame', async ({
    page,
  }) => {
    await openLive(page, phone, seasonsLive, { devicePreferences: { appearance: 'dark' } });
    const plate = livePlates(page).first();
    await expect(plate).toHaveAttribute('data-ks-live-ready', 'true');
    const { frame } = await frameAt(page, 0);
    expect(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(22, 20, 15)');
    const index = await scroller(page)
      .locator('[data-ks-figure]')
      .evaluateAll((nodes) => nodes.findIndex((node) => node.querySelector('iframe') !== null));
    expect(index).toBeGreaterThanOrEqual(0);
    const figure = scroller(page).locator('[data-ks-figure]').nth(index);
    await figure.getByRole('button', { name: 'Text version of this picture' }).click();
    await expect(figure.locator('iframe')).toHaveCount(0);
    await expect(figure.getByText(/Sun/u).first()).toBeVisible();
  });

  test('moves the program between paragraphs with no animation at all for a reader who asked for none', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLive(page, phone, seasonsLive);
    await expect(livePlates(page).first()).toHaveAttribute('data-ks-live-ready', 'true');
    await readBeat(page, beats[1]!.id);
    await readBeat(page, beats[4]!.id);
    const transitions = await livePlates(page).evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-ks-figure-transition')),
    );
    expect(transitions.includes('tween')).toBe(false);
  });

  test('draws the picture as always, with nothing live, when the server sent no program (the switch is off)', async ({
    page,
  }) => {
    const { served } = await openLive(page, phone, undefined, { switchedOn: false, pictureStyle: 'notebook' });
    await expect(scroller(page).locator('[data-ks-figure-style="notebook"]').first()).toBeVisible();
    await expect(livePlates(page)).toHaveCount(0);
    await expect(scroller(page).locator('iframe')).toHaveCount(0);
    await expect(scroller(page).locator('[data-ks-figure-style="live-fallback"]')).toHaveCount(0);
    // The app still says what it can draw; it is the server that decides to send.
    expect(served.commands.find((command) => command.path === '/v1/experience/open')?.body.capabilities).toMatchObject({
      livePictures: 1,
    });
  });

  test('keeps the app’s own policy on every page: no frames at all unless the world serves live pictures', async ({
    page,
  }) => {
    const off = await page.goto('/welcome');
    expect(off?.headers()['content-security-policy']).toContain("frame-src 'none';");
    await page.setExtraHTTPHeaders({ 'x-ks-e2e-live-pictures': '1' });
    const on = await page.goto('/welcome');
    const policy = on?.headers()['content-security-policy'] ?? '';
    // Exactly the one frame file, never 'self': a frame cannot be sent anywhere else of the app.
    expect(policy).toContain('frame-src http://127.0.0.1:');
    expect(policy).toMatch(/frame-src http:\/\/127\.0\.0\.1:\d+\/live-frame\.html;/u);
    expect(policy).toContain("script-src 'self';");
    expect(policy).toContain("frame-ancestors 'none';");
    expect(on?.headers()['x-frame-options']).toBe('DENY');
  });

  for (const [reason, code, expected] of [
    ['does not parse', 'const = ;', /error/iu],
    ['throws as it is built', "kit.part('a', { d: kit.pen.nope(1) });", /error/iu],
    ['throws when the reader moves', 'kit.finish(300); onState(() => { throw new Error("no"); });', /error/iu],
    ['throws later, in a timer', 'kit.finish(300); setTimeout(() => { throw new Error("later"); }, 50);', /error/iu],
  ] as const)
    test(`draws the fixed picture when the program ${reason}`, async ({ page }) => {
      await openLive(page, phone, program(code, { title: 'Broken' }), { pictureStyle: 'notebook' });
      const fallback = scroller(page).locator('[data-ks-figure-style="live-fallback"]').first();
      await expect(fallback).toBeVisible({ timeout: 8000 });
      await expect(fallback).toHaveAttribute('data-ks-figure-reason', expected);
      // Nothing live is left of it, and the picture is drawn as it would have been, under its own name.
      await expect(fallback.locator('iframe')).toHaveCount(0);
      await expect(fallback.locator('[data-ks-figure-style="notebook"]')).toBeVisible();
      await expect(fallback.getByRole('img', { name: orbitWords, exact: true })).toBeVisible();
    });

  test('draws the fixed picture when the program throws in a drag it handed the pen, with the line it came from', async ({
    page,
  }) => {
    const code =
      'kit.finish(300);\nkit.drag({ x: 0, y: 0, width: 360, height: 300 }, () => {\n  throw new Error("in a drag");\n});';
    await openLive(page, phone, program(code, { title: 'Broken' }), { pictureStyle: 'notebook' });
    const { element } = await frameAt(page, 0);
    const box = (await element.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    const fallback = scroller(page).locator('[data-ks-figure-style="live-fallback"]').first();
    await expect(fallback).toBeVisible({ timeout: 8000 });
    await expect(fallback).toHaveAttribute('data-ks-figure-reason', /in a drag \(program line 3\)/u);
    await expect(fallback.locator('iframe')).toHaveCount(0);
    await expect(fallback.getByRole('img', { name: orbitWords, exact: true }).first()).toBeAttached();
    // It stays the fixed picture: the layout learning the picture's height does not bring the frame back.
    await page.waitForTimeout(1500);
    await expect(scroller(page).locator('[data-ks-figure-style="live-fallback"]').first()).toBeVisible();
  });

  test('draws the fixed picture when the frame never starts, after 3 s', async ({ page }) => {
    await page.route('**/live-frame.html', (route) => route.abort());
    const began = Date.now();
    await openLive(page, phone, seasonsLive);
    const fallback = scroller(page).locator('[data-ks-figure-style="live-fallback"]').first();
    await expect(fallback).toBeVisible({ timeout: 8000 });
    expect(Date.now() - began).toBeGreaterThan(2500);
    await expect(fallback).toHaveAttribute('data-ks-figure-reason', /not ready in 3 s/u);
  });

  test('draws the fixed picture when the program was checked against another pen than the frame carries', async ({
    page,
  }) => {
    await openLive(page, phone, [{ ...seasonsLive[0]!, kitVersion: 'ink-sketch-r7.0' }]);
    const fallback = scroller(page).locator('[data-ks-figure-style="live-fallback"]').first();
    await expect(fallback).toBeVisible({ timeout: 8000 });
    await expect(fallback).toHaveAttribute('data-ks-figure-reason', /another pen/u);
  });

  test('is no worse for an accessibility scan than the same Scroll without it, at both sizes', async ({ page }) => {
    for (const { viewport } of viewports) {
      await page.setViewportSize(viewport);
      await openLive(page, viewport, seasonsLive);
      await expect(livePlates(page).first()).toHaveAttribute('data-ks-live-ready', 'true');
      await page.waitForTimeout(700);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const serious = results.violations
        .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
        .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
      expect(serious).toEqual([]);
    }
  });

  test('the reader’s own words stay under the picture whatever draws it: the same name, the same Text chip', async ({
    page,
  }) => {
    await openLive(page, phone, seasonsLive);
    await expect(livePlates(page).first()).toHaveAttribute('data-ks-live-ready', 'true');
    const named = scroller(page).getByRole('img', { name: orbitWords, exact: true });
    await expect(named.first()).toBeAttached();
    await expect(scroller(page).getByRole('button', { name: 'Text version of this picture' }).first()).toBeVisible();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The same hostile programs, now through the host the way the server would have served them
// ---------------------------------------------------------------------------------------------------------------------

/** A program that runs one probe and says the result in its status line (the page reads it under the picture). */
const probeProgram = (body: string) =>
  `(async () => { let r; try { r = await (async () => { ${body} })(); } catch (e) { r = 'threw ' + e.name; } setNow(String(r).slice(0, 120)); })(); kit.finish(300);`;

test.describe('what a program that was never checked can do in the app', () => {
  const inApp: readonly { readonly name: string; readonly body: string; readonly says: string | RegExp }[] = [
    {
      name: 'read the page’s document',
      body: "try { return 'read ' + window.parent.document.title; } catch (e) { return 'blocked ' + e.name; }",
      says: 'blocked SecurityError',
    },
    {
      name: 'change the page’s address',
      body: "try { window.top.location.href = 'http://127.0.0.1:4431/'; return 'navigated'; } catch (e) { return 'blocked ' + e.name; }",
      says: /^(blocked SecurityError|navigated)$/u,
    },
    {
      name: 'read what the app keeps in local storage',
      body: "try { return 'read ' + localStorage.getItem('ks.device.preferences'); } catch (e) { return 'blocked ' + e.name; }",
      says: 'blocked SecurityError',
    },
    {
      name: 'read the page’s cookies',
      body: 'try { return "cookie " + JSON.stringify(document.cookie); } catch (e) { return "blocked " + e.name; }',
      says: /^(cookie ""|blocked SecurityError)$/u,
    },
    {
      name: 'ask the API',
      body: "try { const r = await fetch('/v1/experience/exposures/x/document'); return 'got ' + r.status; } catch (e) { return 'blocked ' + e.name; }",
      says: 'blocked TypeError',
    },
    {
      name: 'reach the page’s window objects',
      body: "try { return 'saw ' + typeof window.parent.localStorage.length; } catch (e) { return 'blocked ' + e.name; }",
      says: 'blocked SecurityError',
    },
  ];

  for (const probe of inApp)
    test(`cannot ${probe.name}`, async ({ page }) => {
      const preferences = JSON.stringify({ appearance: 'light' });
      const { consoleErrors } = await openLive(page, phone, program(probeProgram(probe.body)), {
        devicePreferences: { appearance: 'light' },
      });
      const started = page.url();
      const title = await page.title();
      await expect(nowLine(page)).toBeVisible({ timeout: 8000 });
      const said = (await nowLine(page).innerText()).trim();
      if (typeof probe.says === 'string') expect(said).toBe(probe.says);
      else expect(said).toMatch(probe.says);
      await page.waitForTimeout(300);
      // The page is where it was, as it was, with what it kept intact.
      expect(page.url()).toBe(started);
      expect(await page.title()).toBe(title);
      expect(await page.evaluate(() => window.localStorage.getItem('ks.device.preferences'))).toBe(preferences);
      // The attempts that the policy stopped said so, and nothing about the page.
      for (const text of consoleErrors) expect(text).not.toMatch(/pwned/u);
    });

  test('cannot send the page a message that is not one of the five', async ({ page }) => {
    // Garbage first (ignored; the picture stays live and says its own line), then a flood (it is no longer heard: the fixed picture).
    const garbage = `
      const tell = (m) => window.parent.postMessage(m, '*');
      tell({ type: 'ks-size', h: 99999 }); tell({ type: 'ks-now', text: 'x'.repeat(1000) }); tell({ type: 'ks-ready', evil: 1 });
      tell({ type: 'ks-state', state: {} }); tell('ks-ready'); tell(null); tell({ type: '__proto__' });
      setNow('still here'); kit.finish(300);`;
    await openLive(page, phone, program(garbage));
    await expect(livePlates(page).first()).toHaveAttribute('data-ks-live-ready', 'true');
    await expect(nowLine(page)).toHaveText('still here');
    // The height is the program's own, never what a message said.
    expect(Number(await livePlates(page).first().getAttribute('data-ks-live-height'))).toBe(300);
  });

  test('is no longer heard when it floods the page with messages', async ({ page }) => {
    const flood = `for (let i = 0; i < 400; i += 1) window.parent.postMessage({ type: 'ks-now', text: 'n' + i }, '*'); kit.finish(300);`;
    await openLive(page, phone, program(flood));
    const fallback = scroller(page).locator('[data-ks-figure-style="live-fallback"]').first();
    await expect(fallback).toBeVisible({ timeout: 8000 });
    await expect(fallback).toHaveAttribute('data-ks-figure-reason', /too many messages/u);
    await expect(scroller(page).locator('iframe')).toHaveCount(0);
  });

  test('cannot take its own frame anywhere else: the app’s policy names the one file it may frame', async ({
    page,
  }) => {
    const away = `setTimeout(() => { location.href = 'http://127.0.0.1:4431/'; }, 400); kit.finish(300); setNow('going');`;
    await openLive(page, phone, program(away));
    const started = page.url();
    await page.evaluate(() => {
      (window as unknown as { __violations: string[] }).__violations = [];
      document.addEventListener('securitypolicyviolation', (event) =>
        (window as unknown as { __violations: string[] }).__violations.push(
          `${event.effectiveDirective} ${event.blockedURI}`,
        ),
      );
    });
    await expect(nowLine(page)).toHaveText('going');
    await page.waitForTimeout(1500);
    // The navigation was refused (the frame shows the browser's own blocked page, never the app or another site), the page is where it
    // was, and the refusal was the app's policy: `frame-src` names the one file.
    const { frame } = await frameAt(page, 0);
    expect(frame.url()).not.toMatch(/4431|\/live-frame\.html$/u);
    expect(page.url()).toBe(started);
    expect(await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^frame-src /u)]),
    );
  });
});
