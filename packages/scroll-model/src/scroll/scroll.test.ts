import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkStaging } from '../stage/check/index.js';
import { pictureAt, prepareStaging } from '../stage/layout/picture.js';
import { checkScroll, sealScroll, stagedParagraphs } from './check.js';
import { coverOf, paragraphOf } from './cover.js';
import type { ScrollParts } from './document.js';
import { readScroll } from './read.js';
import { readingMinutesOf, readingSecondsOf } from './reading-time.js';
import { MANCHESTER, MANCHESTER_PARTS } from './test-support/manchester.js';

const faults = (parts: ScrollParts): string => {
  const checked = checkScroll(sealScroll(parts));
  return checked.kind === 'valid' ? '' : checked.faults.map(({ at, problem }) => `${at}: ${problem}`).join(' | ');
};

describe('a Scroll', () => {
  it('lets the story of the mock through, before it is stored and after', () => {
    expect(faults(MANCHESTER_PARTS)).toBe('');
    expect(readScroll(JSON.parse(JSON.stringify(MANCHESTER)))).toEqual({ kind: 'valid', scroll: MANCHESTER });
  });

  it.each(['manchester', 'homepage', 'watch', 'longest', 'shortest'])(
    'checks the sample "%s" as it would a new one',
    (name) => {
      const file = new URL(`../../fixtures/documents/${name}.json`, import.meta.url);
      const checked = checkScroll(JSON.parse(readFileSync(file, 'utf8')));
      expect(checked.kind === 'valid' ? [] : checked.faults).toEqual([]);
    },
  );

  it('refuses two paragraphs with one id, a picture that does not fit the words, and a changed text', () => {
    const [first, ...rest] = MANCHESTER_PARTS.paragraphs;
    if (first === undefined) throw new Error('the fixture has paragraphs');
    expect(faults({ ...MANCHESTER_PARTS, paragraphs: [first, first, ...rest.slice(1)] })).toContain('have the id p1');
    expect(faults({ ...MANCHESTER_PARTS, paragraphs: MANCHESTER_PARTS.paragraphs.slice(0, 20) })).toContain('staging.');
    expect(checkScroll({ ...MANCHESTER, dek: 'Another line than the one that was sealed.' })).toMatchObject({
      kind: 'invalid',
      faults: [{ at: 'integrity' }],
    });
  });

  it('refuses bold words that are not in the text', () => {
    const paragraphs = MANCHESTER_PARTS.paragraphs.map((paragraph) =>
      paragraph.kind === 'told' ? { ...paragraph, strong: ['the moon'] } : paragraph,
    );
    expect(faults({ ...MANCHESTER_PARTS, paragraphs })).toContain('paragraphs.0.strong');
  });

  it('refuses what is no document at all', () => {
    for (const input of [undefined, null, 'text', [], { schemaVersion: 'scroll-document.v3' }, () => 0])
      expect(checkScroll(input).kind).toBe('invalid');
  });

  it('counts the words and a moment for each new picture', () => {
    const { paragraphs, staging } = MANCHESTER;
    expect(readingSecondsOf(MANCHESTER)).toBeGreaterThan(90);
    expect(readingSecondsOf(MANCHESTER)).toBeLessThan(150);
    const half = readingSecondsOf({ paragraphs: paragraphs.slice(0, 11), staging });
    expect(half).toBeLessThan(readingSecondsOf(MANCHESTER));
    expect(readingMinutesOf(MANCHESTER)).toBeCloseTo(readingSecondsOf(MANCHESTER) / 60, 1);
  });

  it('has a cover that is its first picture and nothing more', () => {
    const cover = coverOf(MANCHESTER);
    expect(cover.stages).toHaveLength(1);
    expect(cover.stages[0]?.beats).toHaveLength(1);
    expect(pictureAt(prepareStaging(cover), 0, 0)).toEqual(pictureAt(prepareStaging(MANCHESTER.staging), 0, 0));
  });

  it('names its paragraphs for the picture and for the reader alike', () => {
    expect(paragraphOf(MANCHESTER, 'p11')).toMatchObject({ kind: 'quote' });
    expect(paragraphOf(MANCHESTER, 'p99')).toBeUndefined();
    const staged = stagedParagraphs(MANCHESTER.paragraphs);
    expect(checkStaging(MANCHESTER.staging, MANCHESTER.title, staged).ok).toBe(true);
  });
});
