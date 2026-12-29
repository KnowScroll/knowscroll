import type { ReadScrollQuickAnswerFacts } from '../public.js';
import { readAskedPart } from './scroll-ask-facts.js';

/** More passages than this are not offered: the nearest ones before the reader's place are the ones a question is about. */
const MAX_PASSAGES = 24;

/**
 * See `ReadScrollQuickAnswerFacts`. The passages are the paragraphs from the start of the Scroll up to and including the reader's own, nothing
 * after it: a Quick answer cannot spoil what the reader has not come to. A revision the review gate holds, or an anchor that is not a
 * paragraph, is absent.
 */
export const readScrollQuickAnswerFacts: ReadScrollQuickAnswerFacts = async (scope, ref, stopId) => {
  const asked = await readAskedPart(scope, ref, stopId);
  if (asked === undefined) return undefined;
  const { title, paragraphs } = asked.scroll;
  const at = paragraphs.findIndex((paragraph) => paragraph.id === asked.partId);
  if (at === -1) return undefined;
  return {
    title,
    passages: paragraphs
      .slice(0, at + 1)
      .slice(-MAX_PASSAGES)
      .map(({ id, text }) => ({ stopId: id, text })),
  };
};
