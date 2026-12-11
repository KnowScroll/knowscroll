import type { WrittenScrollV3 } from '@knowscroll/scroll-model/producer';
import { sharedStems, wordsOf } from '../domain/ask-support.js';
import { fixtureReplyV3 } from './spike-v3/writer-v3.fixture.js';

/**
 * CI FIXTURES for the support repair, never product content and never provider output. The draft is the invented Orrin essay of
 * `spike-v3/writer-v3.fixture.ts` with eight sentences reworded so that each shares a word with the passage it cites (the fixture's connecting
 * sentences, "Slant is the key.", share none, and a paraphrase that keeps one word of a long sentence is not enough for the check; it never takes such a sentence for granted: it is the kind this check exists for).
 * The fake checker answers as a careful reader would: every sentence supported with the passage and the stretch of it that shares most words with the
 * sentence, a sentence that shares none as stating no fact, and a sentence the test marks as unsupported.
 */

const REWORDED: readonly (readonly [item: number, from: string, to: string])[] = [
  [2, 'Picture the orbit drawn to scale.', 'Picture the nearest and farthest points of the orbit drawn to scale.'],
  [3, 'There is a stranger detail.', 'There is a stranger detail about the nearest point.'],
  [
    3,
    'If nearness made things hotter, the north would be warmest exactly when it is coldest.',
    'If nearness made things hotter, the north would be warmest in the south’s summer.',
  ],
  [7, 'Slant is the key.', 'Low angle is the key.'],
  [10, 'Day length follows the same rule.', 'Day length follows the same rule of angle and sunlight.'],
  [
    14,
    'Days would stay nearly the same length wherever you lived,',
    'Day length would stay nearly the same wherever you lived,',
  ],
];
const REWORDED_SIMPLE: readonly (readonly [item: number, from: string, to: string])[] = [
  [3, 'So nearness is not the cause.', 'So nearness to Vael is not the cause.'],
];

/** The fixture essay with those sentences reworded: a draft whose every sentence a careful reader can quote a passage for. */
export function cleanDraft(): WrittenScrollV3 {
  const reply = JSON.parse(JSON.stringify(fixtureReplyV3())) as { items: Record<string, string>[] };
  for (const [index, from, to] of REWORDED) {
    const item = reply.items[index]!;
    if (!item['text']?.includes(from)) throw new Error(`CI fixture: item ${String(index)} has no "${from}"`);
    item['text'] = item['text'].replace(from, to);
  }
  for (const [index, from, to] of REWORDED_SIMPLE) {
    const item = reply.items[index]!;
    if (!item['simple']?.includes(from)) throw new Error(`CI fixture: item ${String(index)} has no simple "${from}"`);
    item['simple'] = item['simple'].replace(from, to);
  }
  return reply as unknown as WrittenScrollV3;
}

/** The draft with one sentence added to the end of a paragraph (an item of the reply, counted from 0). */
export function withSentence(draft: WrittenScrollV3, item: number, sentence: string): WrittenScrollV3 {
  const copy = JSON.parse(JSON.stringify(draft)) as { items: Record<string, string>[] };
  const target = copy.items[item]!;
  target['text'] = `${target['text']!} ${sentence}`;
  return copy as unknown as WrittenScrollV3;
}

/** A sentence a connecting writer adds, and the passage it cites ("e4") never states. */
export const UNCITED = 'Nothing needs to be broken at either end.';
export const UNCITED_TOO = 'The difference between the two is easy to miss.';
/** What a repair that says it from the passage writes in place of `UNCITED`: a sentence of its own that passage e1 states. */
export const MENDED = 'The lean keeps pointing the same way all year.';

/**
 * The passage and the words of it that share the most key words with the sentence (a stretch of 6 to 24 words, at most 240 characters), or none when no
 * stretch shares one. The fake checker answers with them, as a careful reader would name the passage that states a sentence.
 */
export function bestSupport(
  sentence: string,
  cited: ReadonlyMap<string, string>,
): { readonly passage: string; readonly quote: string } | undefined {
  let best: { readonly passage: string; readonly quote: string; readonly shared: number } | undefined;
  for (const [passage, text] of cited) {
    const words = text.split(/\s+/u);
    for (let start = 0; start < words.length; start += 1)
      for (const size of [6, 10, 16, 24]) {
        const quote = words.slice(start, start + size).join(' ');
        if (quote.length > 240 || wordsOf(quote).length < 3) continue;
        const shared = sharedStems(quote, sentence);
        if (best === undefined || shared > best.shared) best = { passage, quote, shared };
      }
  }
  return best === undefined || best.shared === 0 ? undefined : { passage: best.passage, quote: best.quote };
}
