import { describe, expect, it } from 'vitest';
import { WORDS_PER_MINUTE_V3 } from '@knowscroll/scroll-model';
import { MANCHESTER } from '../../../../../../scroll-model/src/scroll/test-support/manchester.js';
import { CANARY_CAPABILITIES, readingUnitsOf } from './document-units.js';

describe('the canary reads a Scroll', () => {
  it('declares a Scroll and a Reel, as the app does', () => {
    expect(CANARY_CAPABILITIES.documentSchemas).toEqual(['scroll-document.v4', 'reel-document.v1']);
  });

  it('makes a unit of each paragraph, timed by its words', () => {
    expect(readingUnitsOf(MANCHESTER)).toEqual(
      MANCHESTER.paragraphs.map((paragraph) => ({
        id: paragraph.id,
        nominalMs: Math.round((paragraph.text.split(/\s+/u).length * 60_000) / WORDS_PER_MINUTE_V3),
      })),
    );
  });
});
