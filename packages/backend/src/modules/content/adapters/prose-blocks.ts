import {
  beatsOfV3,
  projectText,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  walkBlocks,
} from '@knowscroll/scroll-model';
import type { LibraryPassageSource } from '../public.js';
import { readStoredScroll } from './stored-scroll.js';

type Block = LibraryPassageSource['blocks'][number];

/** The prose blocks of a stored Scroll of any format, a quotation's words included. Anything that does not parse has none. */
export function proseBlocksOf(stored: unknown): readonly Block[] {
  const scroll = readStoredScroll(stored);
  switch (scroll?.schemaVersion) {
    case SCROLL_SCHEMA:
      return scroll.paragraphs.map((paragraph) => ({ blockId: paragraph.id, text: paragraph.text }));
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return beatsOfV3(scroll).map((beat) => ({ blockId: beat.id, text: beat.text }));
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return scroll.stops.flatMap((stop): Block[] => {
        if (stop.kind !== 'read') return [];
        const prose = stop.blocks.flatMap((block) => (block.type === 'heading' ? [] : [block.text]));
        return prose.length === 0 ? [] : [{ blockId: stop.id, text: prose.join(' ') }];
      });
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
      return [...walkBlocks(scroll.sections)].flatMap(({ block }): Block[] => {
        if (block.type !== 'paragraph') return [];
        const text = projectText(block);
        return text === null ? [] : [{ blockId: block.id, text }];
      });
    case undefined:
      return [];
  }
}
