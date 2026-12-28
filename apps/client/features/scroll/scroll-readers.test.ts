import spring from '@knowscroll/scroll-model/fixtures/spring-neap-tides.json';
import seasonsV3 from '@knowscroll/scroll-model/fixtures/seasons-v3-ci.json';
import seasons from '@knowscroll/scroll-model/fixtures/seasons-stage-ci.json';
import type { ScrollDocument, ScrollDocumentV2, ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { SCROLL_CAPABILITIES, SCROLL_FOLIO_CAPABILITIES } from './capabilities';
import { ARTICLE_ONLY, capabilitiesFor, EVERY_READER, readerFor } from './scroll-readers';

const article = { document: spring as unknown as ScrollDocument };
const picturedEssay = { document: seasonsV3 as unknown as ScrollDocumentV3 };
const essay = { document: seasons as unknown as ScrollDocumentV2 };

describe('which reader draws a Scroll (scroll-readers.ts)', () => {
  it('draws v1 with the article and v2 with Folio', () => {
    expect(readerFor(article, EVERY_READER)?.reader).toBe('article');
    expect(readerFor(essay, EVERY_READER)?.reader).toBe('folio');
  });

  it('draws v3 with Folio too, and nothing on a screen that offers only the article', () => {
    expect(readerFor(picturedEssay, EVERY_READER)?.reader).toBe('folio');
    expect(readerFor(picturedEssay, EVERY_READER)?.scroll).toBe(picturedEssay);
    expect(readerFor(picturedEssay, ARTICLE_ONLY)).toBeUndefined();
  });

  it('draws nothing a screen does not offer: a v2 Scroll on a v1-only screen needs an update', () => {
    expect(readerFor(essay, ARTICLE_ONLY)).toBeUndefined();
  });

  it('returns the same Scroll it was given, so screens can keep it by identity', () => {
    expect(readerFor(essay, EVERY_READER)?.scroll).toBe(essay);
  });

  it('declares v2, v3 and v4 only for a screen that draws them', () => {
    expect(capabilitiesFor(EVERY_READER)).toBe(SCROLL_FOLIO_CAPABILITIES);
    expect(capabilitiesFor(ARTICLE_ONLY)).toBe(SCROLL_CAPABILITIES);
    expect(SCROLL_FOLIO_CAPABILITIES.documentSchemas).toEqual([
      'scroll-document.v1',
      'scroll-document.v2',
      'scroll-document.v3',
      'scroll-document.v4',
    ]);
    expect(SCROLL_CAPABILITIES.documentSchemas).toEqual(['scroll-document.v1']);
  });
});
