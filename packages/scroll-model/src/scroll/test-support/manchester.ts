import { MANCHESTER_PARAGRAPHS, MANCHESTER_STAGING, MANCHESTER_TITLE } from '../../stage/test-support/manchester.js';
import { Staging } from '../../stage/language.js';
import { sealScroll } from '../check.js';
import { SCROLL_SCHEMA, type Scroll, type ScrollParts } from '../document.js';

/** The approved mock as a whole Scroll. */
export const MANCHESTER_PARTS: ScrollParts = {
  schemaVersion: SCROLL_SCHEMA,
  assetId: 'fixture-manchester',
  revision: 1,
  language: 'en',
  explanationUnitId: 'fixture-manchester-unit',
  title: MANCHESTER_TITLE,
  dek: 'Manchester made cotton. Then it found something better to do.',
  paragraphs: MANCHESTER_PARAGRAPHS.map(({ id, text, quote }) =>
    quote ? { kind: 'quote', id, text, by: 'Johanna Schopenhauer' } : { kind: 'told', id, text },
  ),
  staging: Staging.parse(MANCHESTER_STAGING),
  questions: ['Who robbed the coaches?', 'What happened to the mills after 1853?'],
};
export const MANCHESTER: Scroll = sealScroll(MANCHESTER_PARTS);
