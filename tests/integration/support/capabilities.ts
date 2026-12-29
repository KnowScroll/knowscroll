import { SCROLL_SCHEMA } from '@knowscroll/scroll-model';

/** What an installed app says it can show. */
export const capabilitiesOf = (...documentSchemas: string[]) => ({
  documentSchemas,
  blocks: {} as Record<string, number[]>,
});

/** A client that reads a Scroll and draws its cover. */
export const storyClient = capabilitiesOf(SCROLL_SCHEMA, 'offer-cover.v3');
