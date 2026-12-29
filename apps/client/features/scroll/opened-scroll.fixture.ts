import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import type { Scroll } from '@knowscroll/scroll-model';
import type { OpenedStory } from './scroll-session';

/** A labelled sample Scroll (never product content), and the same Scroll as the server opens it. */
export const sampleScroll = manchester as unknown as Scroll;
export const openedSample: OpenedStory = {
  exposureId: 'fixture-exposure',
  assetId: 'fixture-asset',
  assetRevision: 2,
  document: sampleScroll,
  degradedEssential: [],
};
