import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { coverOf, type Scroll } from '@knowscroll/scroll-model';
import type { ScrollCover } from '@knowscroll/contracts';
import type { OpenedScroll } from './scroll-session';

/** A labelled sample Scroll (never product content), the same Scroll as the server opens it, and its cover. */
export const sampleScroll = manchester as unknown as Scroll;
export const openedSample: OpenedScroll = {
  exposureId: 'fixture-exposure',
  assetId: 'fixture-asset',
  assetRevision: 2,
  document: sampleScroll,
};
export const sampleCover: ScrollCover = {
  version: 'offer-cover.v3',
  readingMinutes: 4,
  paragraphs: sampleScroll.paragraphs.length,
  picture: coverOf(sampleScroll),
};
