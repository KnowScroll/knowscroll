import { describe, expect, it } from 'vitest';
import { OfferCoverSchema } from '@knowscroll/contracts';
import { coverOf, readingMinutesOf } from '@knowscroll/scroll-model';
import { MANCHESTER } from '../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { coverOfDocument } from './offer-cover.js';

describe('the cover of a stored Scroll', () => {
  it('is its first picture, the minutes and the number of paragraphs, and fits the wire', () => {
    const cover = coverOfDocument(MANCHESTER);
    expect(cover).toEqual({
      version: 'offer-cover.v3',
      readingMinutes: readingMinutesOf(MANCHESTER),
      paragraphs: MANCHESTER.paragraphs.length,
      picture: coverOf(MANCHESTER),
    });
    expect(OfferCoverSchema.safeParse(cover).success).toBe(true);
  });

  it.each([
    ['a Reel document', { schemaVersion: 'reel-document.v1', title: 'Fixture Reel', durationMs: 30_000 }],
    ['a Scroll in a format of the past', { ...MANCHESTER, schemaVersion: 'scroll-document.v3' }],
    ['a Scroll without its pictures', { ...MANCHESTER, stages: undefined, staging: undefined }],
    ['a null', null],
    ['an array', [MANCHESTER]],
    ['a string', 'scroll'],
  ])('is nothing, and never a throw, for %s', (_name, document) => {
    expect(coverOfDocument(document)).toBeUndefined();
  });
});
