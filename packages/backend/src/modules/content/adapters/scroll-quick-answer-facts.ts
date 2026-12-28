import {
  beatsOfV3,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import type { ReadScrollQuickAnswerFacts } from '../public.js';
import { readAskedPart, type AskedPart } from './scroll-ask-facts.js';

/** More passages than this are not offered: the nearest ones before the reader's place are the ones a question is about. */
const MAX_PASSAGES = 24;

/** One part a reader reads: its words, and its plainer words where the format has them. */
interface ReadPart {
  readonly id: string;
  readonly text: string;
  readonly simple?: string;
}

/** The parts that are read, in order. The calls of a v2, their options and explanations, its guide lines and play blocks are not among them. */
function readPartsOf({ scroll }: AskedPart): readonly ReadPart[] {
  switch (scroll.schemaVersion) {
    case SCROLL_SCHEMA:
      return scroll.paragraphs.map(({ id, text }) => ({ id, text }));
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return beatsOfV3(scroll).map(({ id, text, simple }) => ({ id, text, simple }));
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return scroll.stops.flatMap((stop) =>
        stop.kind === 'read'
          ? [{ id: stop.id, text: stop.blocks.map((block) => block.text).join(' '), simple: stop.simple }]
          : [],
      );
  }
}

/**
 * See `ReadScrollQuickAnswerFacts`. The passages are the parts from the start of the Scroll up to and including the reader's own, nothing
 * after it: a Quick answer cannot spoil what the reader has not come to. A revision the review gate holds, a v1 document or an anchor that is
 * not a part that is read is absent.
 */
export const readScrollQuickAnswerFacts: ReadScrollQuickAnswerFacts = async (scope, ref, stopId) => {
  const asked = await readAskedPart(scope, ref, stopId);
  if (asked === undefined) return undefined;
  const parts = readPartsOf(asked);
  const at = parts.findIndex((part) => part.id === asked.partId);
  const anchor = parts[at];
  if (anchor === undefined) return undefined;
  return {
    title: asked.scroll.title,
    passages: parts
      .slice(0, at + 1)
      .slice(-MAX_PASSAGES)
      .map(({ id, text }) => ({ stopId: id, text })),
    ...(anchor.simple === undefined ? {} : { anchorSimple: anchor.simple }),
  };
};
