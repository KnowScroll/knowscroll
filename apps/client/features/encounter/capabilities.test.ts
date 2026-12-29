import { CATALOGUE_EDITION, ClientCapabilities } from '@knowscroll/scroll-model';
import { ENCOUNTER_CAPABILITIES } from './capabilities';

describe('what the Explore encounter declares (capabilities.ts)', () => {
  it('names every document the encounter draws: its Scrolls, its Reels, the cover of a Scroll and the newest picture it knows', () => {
    expect(ENCOUNTER_CAPABILITIES).toEqual({
      documentSchemas: ['scroll-document.v4', 'reel-document.v1', 'offer-cover.v3'],
      catalogue: CATALOGUE_EDITION,
      blocks: {},
    });
  });

  it('stays within what the server accepts', () => {
    expect(ClientCapabilities.safeParse(ENCOUNTER_CAPABILITIES).success).toBe(true);
  });
});
