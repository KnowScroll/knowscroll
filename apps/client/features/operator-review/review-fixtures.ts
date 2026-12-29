import type { ReviewListItem, ReviewShow } from '@knowscroll/contracts';
import { sampleCover, sampleScroll } from '../scroll/opened-scroll.fixture';

/**
 * Labelled fixtures for the review screens' tests: the sample Scroll and the answers the routes would give for it. Authored
 * here, so a test proves what the screen draws and sends, not what the server decides (the integration test is the server).
 */
export const FIXTURE_ASSET = '0199a000-0000-7000-8000-0000000000aa';
export const OTHER_ASSET = '0199a000-0000-7000-8000-0000000000bb';
export const fixtureDocument = sampleScroll;

export function fixtureListItem(overrides: Partial<ReviewListItem> = {}): ReviewListItem {
  return {
    assetId: FIXTURE_ASSET,
    revision: 1,
    title: fixtureDocument.title,
    kicker: null,
    documentVersion: 'scroll-document.v4',
    heldAt: '2026-11-21T09:30:00.000Z',
    recipe: 'the-coach-road',
    topic: 'history.cotton',
    coverage: 'mapped',
    readingMinutes: 3,
    answerCheck: null,
    supportCheck: null,
    ...overrides,
  };
}

export function fixtureShow(overrides: Partial<ReviewShow> = {}): ReviewShow {
  return {
    assetId: FIXTURE_ASSET,
    revision: 1,
    heldAt: '2026-11-21T09:30:00.000Z',
    recipe: 'the-coach-road',
    topic: 'history.cotton',
    coverage: 'mapped',
    document: fixtureDocument,
    cover: sampleCover,
    parts: [
      { partId: 'p1', passages: [{ quote: 'The coach carried the week’s money.', source: 'A labelled fixture page' }] },
      { partId: 'title', passages: [{ quote: 'The money went by road.', source: 'Another fixture page' }] },
    ],
    answerCheck: null,
    supportCheck: null,
    ...overrides,
  };
}
