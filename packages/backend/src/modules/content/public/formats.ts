import {
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';

/** Every format a stored Scroll can have, the oldest first: what a client declares in `documentSchemas` to be given one. */
export const SCROLL_FORMATS = [
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
] as const;
export type ScrollFormat = (typeof SCROLL_FORMATS)[number];

/** Whether a client that declares these schemas can be given a Scroll of some format. */
export const readsSomeScroll = (documentSchemas: readonly string[]): boolean =>
  SCROLL_FORMATS.some((format) => documentSchemas.includes(format));
