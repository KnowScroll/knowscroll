/** A part of a Scroll a person can point at: a paragraph, or what was one in an older format, with the passages it rests on. */
export interface CitingPart {
  readonly id: string;
  readonly text: string;
  /** The exact words of each passage it cites. */
  readonly passages: readonly string[];
}

/** For each part of an earlier revision, the paragraph that tells the same thing now, or `null` when none does. */
export type ParagraphMap = Readonly<Record<string, string | null>>;

/**
 * How much of the shorter part's words the other must hold. The same story told again keeps its names, numbers and things and changes the rest,
 * so a third is a lot; and it is asked only of two parts that already rest on the same passage. A wrong answer sends a reader to another
 * paragraph, no answer sends them to the start of the Scroll, so a doubt is `null`.
 */
export const SAME_WORDS_SHARE = 1 / 3;
const SAME_WORDS_AT_LEAST = 2;
/** A passage may have been cut shorter or longer when it was cited again; a few words in common are no passage. */
const PASSAGE_LETTERS_AT_LEAST = 20;

const plain = (text: string): string => text.toLowerCase().replace(/\s+/gu, ' ').trim();

/** The words that carry the matter: names and things by their first letters, so that "opens" is "opened", and every number. */
function wordsThatMatter(text: string): ReadonlySet<string> {
  const words = plain(text).match(/\p{N}[\p{N},.]*\p{N}|\p{N}|\p{L}{4,}/gu) ?? [];
  return new Set(words.map((word) => (/^\p{N}/u.test(word) ? word.replace(/[,.]/gu, '') : word.slice(0, 5))));
}

function sharedWords(one: ReadonlySet<string>, other: ReadonlySet<string>): number {
  let shared = 0;
  for (const word of one) if (other.has(word)) shared += 1;
  return shared;
}

function restOnTheSame(one: CitingPart, other: CitingPart): boolean {
  return one.passages.map(plain).some((passage) =>
    other.passages.map(plain).some((candidate) => {
      const [short, long] = passage.length <= candidate.length ? [passage, candidate] : [candidate, passage];
      return short.length >= PASSAGE_LETTERS_AT_LEAST && long.includes(short);
    }),
  );
}

/**
 * Where each part of an earlier revision is told in a later one (D-527). The same words are the same paragraph. Otherwise it is the paragraph
 * that rests on the same passage and shares the most words, when they are enough. Pure.
 */
export function mapParagraphs(earlier: readonly CitingPart[], later: readonly CitingPart[]): ParagraphMap {
  const candidates = later.map((part) => ({ part, words: wordsThatMatter(part.text) }));
  return Object.fromEntries(
    earlier.map((part) => {
      const same = later.find((candidate) => plain(candidate.text) === plain(part.text));
      if (same !== undefined) return [part.id, same.id];
      const words = wordsThatMatter(part.text);
      let best: { readonly id: string; readonly share: number } | undefined;
      for (const candidate of candidates) {
        if (!restOnTheSame(part, candidate.part)) continue;
        const shared = sharedWords(words, candidate.words);
        const share = shared / Math.max(1, Math.min(words.size, candidate.words.size));
        if (shared >= SAME_WORDS_AT_LEAST && share >= SAME_WORDS_SHARE && share > (best?.share ?? 0))
          best = { id: candidate.part.id, share };
      }
      return [part.id, best?.id ?? null];
    }),
  );
}
