import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { LIVE_PICTURE_LIBRARY } from '../production/live-picture/library.js';
import {
  BUILD_LIMIT_MS,
  FRAME_CONTENT_SECURITY_POLICY,
  LiveCheckerUnavailable,
  liveStateAt,
  makeLiveProgramChecker,
  positionsOf,
  STATE_LIMIT_MS,
} from './live-picture-checker.js';

/**
 * The checker against a real Chrome and the very frame the web ships (#895, D-480). No model is called: the programs are the example library's
 * (round 6, they passed the prototype's checker and the strict judge) and small broken ones written here. On a Mac this runs Playwright's own
 * Chromium; set KS_LIVE_PICTURE_CHROME_PATH to use another Chrome.
 */
const here = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const FRAME_DIR = here('../../../../../../apps/client/public');
const FONT_DIR = here('../../../../../design-tokens/fonts');
// The server's path first (a hosted runner has Google Chrome there), then the Chromium Playwright installed on a developer's Mac.
const chromePath =
  process.env['KS_LIVE_PICTURE_CHROME_PATH'] ??
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : chromium.executablePath());
const haveChrome = existsSync(chromePath);
// A hosted runner's kernel may not allow Chrome's own sandbox for an unprivileged user; the checker's network block and the frame's sandbox still hold.
const checker = makeLiveProgramChecker({
  chromePath,
  frameDir: FRAME_DIR,
  fontDir: FONT_DIR,
  noSandbox: process.env['CI'] === 'true',
});
const never = new AbortController().signal;
const THREE_STATES = [{ upTo: 1 }, { upTo: 2 }, { upTo: 3 }];

/** A program that draws a few labelled shapes and follows the reader: the base of the small broken ones below. */
const GOOD = `const P = kit.pen;
const a = kit.part('a', { d: P.rect(30, 50, 110, 70, 6) });
const b = kit.part('b', { d: P.circle(250, 90, 40) });
const c = kit.part('c', { d: P.rect(110, 190, 140, 50, 6) });
[a, b, c].forEach((p) => kit.blockPart(p));
const items = [
  { id: 'a', part: a, label: kit.label(a, 'Left box', { sides: ['below'] }) },
  { id: 'b', part: b, label: kit.label(b, 'Round part', { sides: ['below'] }) },
  { id: 'c', part: c, label: kit.label(c, 'Lower box', { sides: ['right', 'left'] }) },
];
kit.finish(280);
onState((s) => { kit.follow(s, items); setNow('state ' + (s.beat + 1)); });`;

const kinds = (faults: readonly { readonly kind: string }[]): string[] =>
  [...new Set(faults.map((fault) => fault.kind))].sort();

describe('the checker’s pure parts', () => {
  it('sends the reader’s place as the app does: a whole number holds a state, a fraction is part-way, out of range is held', () => {
    const states = [{ upTo: 1, lit: ['x'] }, { upTo: 3 }, {}];
    expect(liveStateAt(states, 0)).toEqual({
      beat: 0,
      t: 0,
      beats: 3,
      upTo: 1,
      upToNext: 3,
      lit: ['x'],
      reduced: false,
    });
    expect(liveStateAt(states, 0.75)).toMatchObject({ beat: 0, t: 0.75, upTo: 1, upToNext: 3 });
    expect(liveStateAt(states, 1)).toMatchObject({ beat: 1, t: 0, upTo: 3, upToNext: undefined, lit: [] });
    expect(liveStateAt(states, 9)).toMatchObject({ beat: 2, t: 0 });
    expect(liveStateAt(states, -3)).toMatchObject({ beat: 0, t: 0 });
    expect(liveStateAt([], 0)).toMatchObject({ beat: 0, beats: 0, lit: [] });
  });

  it('visits every state and three quarter steps between each pair', () => {
    expect(positionsOf(1)).toEqual([0]);
    expect(positionsOf(3)).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
    expect(positionsOf(0)).toEqual([]);
  });

  it('holds the frame’s policy to the one the Caddy role ships, so the checker runs a program under the policy a reader’s browser applies', () => {
    const shipped = readFileSync(
      here('../../../../../../ops/vps/ansible/roles/caddy/files/live-frame-content-security-policy.txt'),
      'utf8',
    ).trim();
    expect(FRAME_CONTENT_SECURITY_POLICY).toBe(shipped);
  });

  it('states the limits the brief fixes: 2 s to build, 250 ms a state change', () => {
    expect(BUILD_LIMIT_MS).toBe(2_000);
    expect(STATE_LIMIT_MS).toBe(250);
  });
});

describe.skipIf(!haveChrome)('the checker in a real Chrome, with the shipped frame', () => {
  it('starts, runs its own small program and says the fonts are the real ones', async () => {
    const preflight = await checker.preflight(never);
    expect(preflight.fonts).toBe('real');
    expect(preflight.millis).toBeGreaterThan(0);
  }, 60_000);

  it('passes a program that is clean, draws screenshots of every state and reports the height it asked for', async () => {
    const result = await checker.check({ program: GOOD, states: THREE_STATES, seed: 'p1', shots: true }, never);
    expect(result.faults).toEqual([]);
    expect(result.height).toBe(280);
    expect(result.schemes).toEqual(['light', 'dark']);
    expect(result.shots.map((shot) => shot.state)).toEqual([0, 1, 2]);
    for (const shot of result.shots) {
      expect(shot.mediaType).toBe('image/jpeg');
      expect(shot.bytes.byteLength).toBeGreaterThan(2_000);
      expect([...shot.bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    }
  }, 90_000);

  it('catches a program that throws while it builds, with the line it threw at', async () => {
    const program = GOOD.replace('kit.finish(280);', 'kit.finish(280);\nkit.noSuchCall();');
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(kinds(result.faults)).toEqual(['error']);
    expect(result.faults[0]?.text).toMatch(/^error: .*kit\.noSuchCall.*\(program line 12\): "kit\.noSuchCall\(\);"/u);
  }, 60_000);

  it('catches a label laid over another label, and says where', async () => {
    const program = `const a = kit.part('a', { d: kit.pen.rect(40, 60, 200, 120, 6) });
kit.blockPart(a);
const one = kit.text('labels', 'First long label here', { size: 16 });
const two = kit.text('labels', 'Second long label here', { size: 16 });
one.move(40, 100, 'start'); two.move(44, 104, 'start');
kit.finish(240);
onState((s) => { a.set(MIX.clamp(MIX.reached(s, 2)), 0); setNow('x'); });`;
    const result = await checker.check(
      { program, states: [{ upTo: 1 }, { upTo: 2 }], seed: 'p1', shots: false },
      never,
    );
    expect(kinds(result.faults)).toContain('text/text');
    const overlap = result.faults.find((fault) => fault.kind === 'text/text');
    expect(overlap?.text).toMatch(/^text\/text: "First long label here" over "Second long label here"$/u);
    expect(overlap?.place).toEqual({ state: 0, offset: 0 });
  }, 60_000);

  it('catches a drawing that does not change between states', async () => {
    const program = GOOD.replace(
      "onState((s) => { kit.follow(s, items); setNow('state ' + (s.beat + 1)); });",
      'onState(() => { setNow("same"); });',
    );
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(kinds(result.faults)).toContain('static');
  }, 60_000);

  it('measures a text in the picture’s own units: size 13 is allowed, as the writer is told, and a smaller one is a fault that names its size', async () => {
    // The frame is 358 px over a 360-unit plate: a text of 13 units is 12.93 px, and was once a fault the writer could not see how to fix.
    const sized = (size: number): string =>
      GOOD.replace(
        "kit.label(a, 'Left box', { sides: ['below'] })",
        `kit.label(a, 'Left box', { sides: ['below'], size: ${String(size)} })`,
      );
    const at13 = await checker.check({ program: sized(13), states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(at13.faults.map((fault) => fault.text)).toEqual([]);
    const at12 = await checker.check({ program: sized(12.5), states: THREE_STATES, seed: 'p1', shots: false }, never);
    // Three states are nine places, in two schemes: one text, eighteen faults, one distinct.
    expect(at12.faults).toHaveLength(18);
    expect(new Set(at12.faults.map((fault) => fault.text))).toEqual(
      new Set(['small: "Left box" is size 12.5, the least is 13']),
    );
    expect(kinds(at12.faults)).toEqual(['small']);
  }, 90_000);

  it('lets a text marked data-small be 11 to 12 units, and no smaller', async () => {
    const note = (size: number, small: boolean): string =>
      GOOD.replace(
        'kit.finish(280);',
        `kit.text('labels', 'Footnote', { size: ${String(size)}, x: 180, y: 268${small ? ', small: true' : ''} });\nkit.finish(280);`,
      );
    const run = (program: string) => checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect((await run(note(12, true))).faults).toEqual([]);
    expect((await run(note(12, false))).faults.map((fault) => fault.text)).toEqual(
      expect.arrayContaining(['small: "Footnote" is size 12, the least is 13']),
    );
    expect((await run(note(10.5, true))).faults.map((fault) => fault.text)).toEqual(
      expect.arrayContaining(['small: "Footnote" is size 10.5, the least is 13']),
    );
  }, 120_000);

  it('refuses a request that leaves the page: a program that asks for the network gets a violation, never an answer', async () => {
    const program = `${GOOD}\nconst img = kit.el('image', { href: 'https://example.com/pixel.png', x: 0, y: 0, width: 10, height: 10 }, kit.layer('top'));`;
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    // The frame's policy has img-src data: only, so the browser refuses it and says so; the route would have refused it too.
    expect(result.faults.some((fault) => fault.kind === 'error' || fault.kind === 'network')).toBe(true);
  }, 60_000);

  it('runs the program in an opaque origin with no storage, as a reader’s frame does', async () => {
    const program = GOOD.replace(
      'kit.finish(280);',
      `if (window.origin !== 'null') throw new Error('the frame has an origin: ' + window.origin);
let stored = 'readable';
try { stored = typeof window.localStorage.getItem; } catch (e) { stored = 'blocked'; }
if (stored !== 'blocked') throw new Error('storage is readable');
kit.finish(280);`,
    );
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(result.faults).toEqual([]);
  }, 60_000);

  it('gives a program that calls fetch no answer and a fault, and the call goes nowhere', async () => {
    const program = GOOD.replace(
      'kit.finish(280);',
      "fetch('https://example.com/secret').then(() => { throw new Error('the network answered'); });\nkit.finish(280);",
    );
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(kinds(result.faults)).toContain('error');
    expect(result.faults.map((fault) => fault.text).join('\n')).not.toContain('the network answered');
  }, 60_000);

  it('ends a program that never stops building within the time limit, and the call returns', async () => {
    const started = Date.now();
    const result = await checker.check(
      { program: 'for (;;) {}', states: THREE_STATES, seed: 'p1', shots: false },
      never,
    );
    expect(kinds(result.faults)).toEqual(['timeout']);
    expect(result.faults[0]?.text).toMatch(/did not finish building its drawing within 2 seconds/u);
    expect(Date.now() - started).toBeLessThan(25_000);
  }, 60_000);

  it('ends a program whose state handler never returns, and the call returns', async () => {
    const program = `${GOOD.replace("setNow('state ' + (s.beat + 1));", "if (s.beat > 0) { for (;;) {} } setNow('x');")}`;
    const started = Date.now();
    const result = await checker.check({ program, states: THREE_STATES, seed: 'p1', shots: false }, never);
    expect(kinds(result.faults)).toEqual(['timeout']);
    expect(Date.now() - started).toBeLessThan(25_000);
  }, 60_000);

  it('flags a state change that is slow but ends', async () => {
    const program = GOOD.replace(
      "setNow('state ' + (s.beat + 1));",
      "const t0 = Date.now(); while (Date.now() - t0 < 400) {} setNow('slow');",
    );
    const result = await checker.check(
      { program, states: [{ upTo: 1 }, { upTo: 2 }], seed: 'p1', shots: false },
      never,
    );
    expect(
      result.faults.some(
        (fault) => fault.kind === 'timeout' && /took \d+ ms to take a change of state/u.test(fault.text),
      ),
    ).toBe(true);
  }, 60_000);
});

describe.skipIf(!haveChrome)('the checker against the example library (programs that passed the prototype)', () => {
  it.each(LIVE_PICTURE_LIBRARY.map((entry) => [entry.key, entry] as const))(
    'passes %s in the shipped frame',
    async (_key, entry) => {
      const result = await checker.check(
        { program: entry.code, states: entry.states, seed: entry.pictureId, shots: false },
        never,
      );
      expect(result.faults.map((fault) => fault.text)).toEqual([]);
    },
    120_000,
  );
});

describe.skipIf(!haveChrome)('a checker that cannot run says so', () => {
  it('names a missing Chrome, a missing frame and missing fonts, and never starts anything', async () => {
    await expect(
      makeLiveProgramChecker({ chromePath: '/nonexistent/chrome', frameDir: FRAME_DIR }).check(
        { program: GOOD, states: THREE_STATES, seed: 'p', shots: false },
        never,
      ),
    ).rejects.toMatchObject({ name: 'LiveCheckerUnavailable', code: 'chrome_missing' });
    await expect(
      makeLiveProgramChecker({ chromePath, frameDir: '/nonexistent' }).check(
        { program: GOOD, states: THREE_STATES, seed: 'p', shots: false },
        never,
      ),
    ).rejects.toMatchObject({ code: 'frame_missing' });
    await expect(
      makeLiveProgramChecker({ chromePath, frameDir: FRAME_DIR, noSandbox: true }).check(
        { program: GOOD, states: THREE_STATES, seed: 'p', shots: false },
        never,
      ),
    ).rejects.toBeInstanceOf(LiveCheckerUnavailable);
  });
});
