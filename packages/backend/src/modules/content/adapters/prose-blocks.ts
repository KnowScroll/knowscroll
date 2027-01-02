import type { LibraryPassageSource } from '../public.js';
import { readStoredScroll } from './stored-scroll.js';

/** The paragraphs of a stored Scroll, a quotation included. Anything that does not parse has none. */
export const proseBlocksOf = (stored: unknown): LibraryPassageSource['blocks'] =>
  (readStoredScroll(stored)?.paragraphs ?? []).map((paragraph) => ({ blockId: paragraph.id, text: paragraph.text }));
