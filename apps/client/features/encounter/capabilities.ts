import { OFFER_COVER_V3_SCHEMA, type ClientCapabilities } from '@knowscroll/contracts';
import { SCROLL_CAPABILITIES } from '../scroll/capabilities';

/** What Explore can draw: Scrolls, Reels, and the cover of a Scroll that is offered. */
export const ENCOUNTER_CAPABILITIES: ClientCapabilities = {
  ...SCROLL_CAPABILITIES,
  documentSchemas: [...SCROLL_CAPABILITIES.documentSchemas, 'reel-document.v1', OFFER_COVER_V3_SCHEMA],
};
