import { declaredCoverSchemas } from '@knowscroll/contracts';
import { ClientCapabilities } from '@knowscroll/scroll-model';
import { ENCOUNTER_CAPABILITIES } from './capabilities';

describe('what the Explore encounter declares (capabilities.ts)', () => {
  it('names every document the encounter draws: its Scrolls, its Reels and the cover of a Scroll', () => {
    expect(ENCOUNTER_CAPABILITIES).toEqual({
      documentSchemas: ['scroll-document.v4', 'reel-document.v1', 'offer-cover.v3'],
      blocks: {},
    });
  });

  it('asks for the cover it can draw, and stays within what the server accepts', () => {
    expect(declaredCoverSchemas(ENCOUNTER_CAPABILITIES.documentSchemas)).toEqual(['offer-cover.v3']);
    expect(ClientCapabilities.safeParse(ENCOUNTER_CAPABILITIES).success).toBe(true);
  });
});
