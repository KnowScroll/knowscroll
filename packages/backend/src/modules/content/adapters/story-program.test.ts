import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { CANVAS } from '../production/story/sketch/record-program.js';
import { makeProgramRecorder } from './story-program.js';

const chromePath =
  process.env['KS_LIVE_PICTURE_CHROME_PATH'] ??
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : chromium.executablePath());
const run = (program: string) =>
  makeProgramRecorder({ chromePath, noSandbox: true })({ program, pictures: 2, canvas: CANVAS });

describe.skipIf(!existsSync(chromePath))('a drawing program in its closed Chrome', () => {
  it('gives back what it told its canvas', async () => {
    const recorded = await run('function draw(ctx, u) { ctx.fillRect(10 + u * 50, 20, 30, 40); }');
    expect(recorded).toMatchObject({
      kind: 'drawn',
      pictures: [
        [['fillRect', expect.any(String), 10, 20, 30, 40]],
        [['fillRect', expect.any(String), 60, 20, 30, 40]],
      ],
    });
  }, 60_000);

  it('is stopped when it never ends, and reaches nothing', async () => {
    expect(await run('function draw() { for (;;) {} }')).toMatchObject({ kind: 'stopped' });
    const asks =
      'function draw(ctx) { const r = new XMLHttpRequest(); r.open("GET", "https://example.com", false); r.send(); }';
    expect(await run(asks)).toMatchObject({ kind: 'stopped' });
  }, 60_000);
});
