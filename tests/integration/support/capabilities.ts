import { CATALOGUE_EDITION, SCROLL_SCHEMA } from '@knowscroll/scroll-model';

/** What an installed app says it can show. */
export const capabilitiesOf = (...documentSchemas: string[]) => ({
  documentSchemas,
  catalogue: CATALOGUE_EDITION,
  blocks: {} as Record<string, number[]>,
});

/** A client that reads a Scroll and nothing else. */
export const scrollCapabilities = capabilitiesOf(SCROLL_SCHEMA);

/** A client that shows both formats. */
export const bothFormats = capabilitiesOf(SCROLL_SCHEMA, 'reel-document.v1');

/** A client that reads a Scroll and draws its cover. */
export const storyClient = capabilitiesOf(SCROLL_SCHEMA, 'offer-cover.v3');
