/** Somebody who speaks for themselves does not say "he said". */
const ABOUT_THE_SPEAKER = /\b(?:he|she|they) (?:said|says|wrote|told|recalled|added|explained)\b/iu;

const plain = (text: string): string =>
  text
    .replace(/[‘’]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/\s+/gu, ' ')
    .replace(/\.\.\.|…/gu, '')
    .trim()
    .toLowerCase();

/** What a passage itself puts between quotation marks: the whole of it when the page set it apart. A mark that is never closed holds to the end. */
const quotedIn = (passage: string): readonly string[] =>
  /^“.*”(?: \([^)]*\))?$/su.test(passage)
    ? [plain(passage)]
    : plain(passage)
        .split('"')
        .filter((_, part) => part % 2 === 1);

/** Why these are not the words of the person they are given to; null when a passage quotes them. */
export function quotationFault(
  { quote, by }: { readonly quote: string; readonly by: string },
  passages: readonly string[],
): string | null {
  const words = plain(quote).replace(/^"|"$/gu, '');
  if (ABOUT_THE_SPEAKER.test(quote))
    return `the passage tells this about ${by}; it is not what they said. Tell it, or quote their own words`;
  if (passages.some((passage) => quotedIn(passage).some((quoted) => quoted.includes(words)))) return null;
  return passages.some((passage) => plain(passage).includes(words))
    ? `these are the words of the passage, not of ${by}. Quote only what stands between quotation marks in a passage`
    : 'this quotation is not word for word in the passages it cites';
}
