import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { MANCHESTER } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { drawingsOf, makeStoryStills } from './story-stills.js';

// The browser of the live picture checker's test: without one, only the drawings are checked.
const chromePath =
  process.env['KS_LIVE_PICTURE_CHROME_PATH'] ??
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : chromium.executablePath());
const pictured = MANCHESTER.staging.stages.flatMap((stage) =>
  stage.beats.filter((beat) => !('shot' in beat && beat.shot === 'quote')).map((beat) => beat.p),
);

describe('the stills of a story', () => {
  it('are one drawing for each beat that is not a quotation, named by its paragraph, and the same every time', () => {
    const drawings = drawingsOf(MANCHESTER.staging);
    expect(drawings.map(({ paragraph }) => paragraph)).toEqual(pictured);
    expect(drawings.every(({ svg }) => svg.startsWith('<svg'))).toBe(true);
    expect(drawingsOf(MANCHESTER.staging)).toEqual(drawings);
    expect(new Set(drawings.map(({ svg }) => svg)).size).toBeGreaterThan(1);
  });

  it.skipIf(!existsSync(chromePath))(
    'are photographs of those drawings',
    async () => {
      const fontDir = fileURLToPath(new URL('../../../../../design-tokens/fonts', import.meta.url));
      const draw = makeStoryStills({ chromePath, fontDir, noSandbox: true });
      const stills = await draw(MANCHESTER.staging);
      expect(stills.map(({ paragraph }) => paragraph)).toEqual(pictured);
      for (const { jpeg } of stills)
        expect(Buffer.from(jpeg, 'base64').subarray(0, 3)).toEqual(Buffer.from('ffd8ff', 'hex'));
      expect(await draw(MANCHESTER.staging)).toEqual(stills);
    },
    60_000,
  );
});
