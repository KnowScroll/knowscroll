import { OFFER_COVER_SCHEMA, OFFER_COVER_V2_SCHEMA, OFFER_COVER_V3_SCHEMA } from '@knowscroll/contracts';
import { capabilitiesFor, EVERY_READER } from '../scroll/scroll-readers';

const SCROLLS = capabilitiesFor(EVERY_READER);

/**
 * Formats this encounter controller can actually render: v1 to v4 Scrolls, and its Reel media player. It also draws
 * a Scroll offer as a cover, so the server sends each Scroll offer's cover with it: `offer-cover.v3` for a v4 Scroll (its
 * first picture), and for an older one `offer-cover.v2` (whose figure may be a document v3 picture) or `offer-cover.v1`. That makes
 * eight names, the most the server takes; the older ones go with the older readers.
 */
export const ENCOUNTER_CAPABILITIES = {
  ...SCROLLS,
  documentSchemas: [
    ...SCROLLS.documentSchemas,
    'reel-document.v1',
    OFFER_COVER_SCHEMA,
    OFFER_COVER_V2_SCHEMA,
    OFFER_COVER_V3_SCHEMA,
  ],
};
