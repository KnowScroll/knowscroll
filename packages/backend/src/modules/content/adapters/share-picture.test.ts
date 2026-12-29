import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { MANCHESTER } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { makePhotographForLinks, sharePageOf, titleSizeOf } from './share-picture.js';

// The browser of the live picture checker's test: without one, only the page is checked.
const chromePath =
  process.env['KS_LIVE_PICTURE_CHROME_PATH'] ??
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : chromium.executablePath());
const wordsOf = (body: string) =>
  body
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();

describe('the picture of a public link', () => {
  it('has no words but the title, though the cover in the Scroll has names on it', () => {
    expect(JSON.stringify(MANCHESTER.staging.stages[0]?.beats[0])).toContain('London');
    expect(wordsOf(sharePageOf(MANCHESTER).body)).toBe(MANCHESTER.title);
  });

  it('writes the title as text, never as markup', () => {
    const { body } = sharePageOf({ ...MANCHESTER, title: '<img src=x> & "so"' });
    expect(body).not.toContain('<img');
    expect(body).toContain('&#60;img src=x&#62; &#38; &#34;so&#34;');
  });

  it('gives a short title a large size, and a long one or a long word a smaller one', () => {
    expect(titleSizeOf('The coach')).toBe(104);
    expect(titleSizeOf('The extraordinarily counterproductive history')).toBeLessThan(
      titleSizeOf('The money left by coach'),
    );
    expect(titleSizeOf('The Million-Dollar Grid')).toBe(titleSizeOf('The Million Dollar Grid'));
    expect(titleSizeOf('W'.repeat(60))).toBe(40);
  });

  it.skipIf(!existsSync(chromePath))(
    'is a JPEG of 1200 by 630',
    async () => {
      const fontDir = fileURLToPath(new URL('../../../../../design-tokens/fonts', import.meta.url));
      const jpeg = await makePhotographForLinks({ chromePath, fontDir, noSandbox: true })(MANCHESTER);
      // The frame header of a baseline JPEG: marker, length, precision, then height and width.
      const frame = jpeg.indexOf(Buffer.from('ffc0', 'hex'));
      expect([jpeg.readUInt16BE(frame + 7), jpeg.readUInt16BE(frame + 5)]).toEqual([1200, 630]);
    },
    60_000,
  );
});
