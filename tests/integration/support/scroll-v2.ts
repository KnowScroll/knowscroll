import { SCROLL_DOCUMENT_V2_SCHEMA_VERSION } from '@knowscroll/scroll-model';
import {
  extractResearch,
  type ResearchPage,
} from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import {
  FIXTURE_SOURCE_V2,
  fixtureResearchPageV2,
} from '../../../packages/backend/src/modules/content/production/orrin.fixture.js';
import { textCapabilities } from './scroll.js';

/** A client that declares both document schemas. */
export const v2Capabilities = {
  ...textCapabilities,
  documentSchemas: [...textCapabilities.documentSchemas, SCROLL_DOCUMENT_V2_SCHEMA_VERSION],
};

/**
 * The page a fixture serves for a recipe URL when the recipe is written about the invented planet Orrin:
 * the Orrin page itself, and for another URL a page of its own (a recipe with two pages gets two).
 */
export function orrinResearchFor(url: string): ResearchPage {
  if (url === fixtureResearchPageV2.url) return fixtureResearchPageV2;
  return extractResearch(
    `<html><title>CI fixture</title><main>${[...FIXTURE_SOURCE_V2, `This invented fixture page for ${url} adds nothing further about Orrin.`].map((text) => `<p>${text}</p>`).join('')}</main></html>`,
    url,
    '2026-10-20T00:00:00.000Z',
  );
}
