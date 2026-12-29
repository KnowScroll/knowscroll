/** Somebody who speaks for themselves does not say "he said". */
const ABOUT_THE_SPEAKER = /\b(?:he|she|they) (?:said|says|wrote|told|recalled|added|explained)\b/iu;

/** Words that turn round what stands beside them. A quotation that leaves one out of its sentence can say the opposite. */
export const TURNS_ROUND =
  /\b(?:not|no|never|nobody|nothing|none|neither|nor|cannot|hardly|without|if|unless|whether|\p{L}+n't)\b/iu;

const plain = (text: string): string =>
  text
    .replace(/[‘’]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/\s+/gu, ' ')
    .replace(/\.\.\.|…/gu, '')
    .trim()
    .toLowerCase();

/** A straight mark opens where a word begins behind it and none ends before it. A curly one says by itself what it does. */
const opens = (text: string, at: number): boolean =>
  text[at] === '“' || (text[at] === '"' && !/[^\s([—–-]/u.test(text[at - 1] ?? ' ') && /\S/u.test(text[at + 1] ?? ' '));

/**
 * What a passage itself puts between quotation marks. A mark that is never closed holds to the end, and one that closes what was never opened
 * holds from the beginning: a page that quotes a whole letter is cut into passages in the middle of it.
 */
function quotedIn(passage: string): readonly string[] {
  if (/^“.*”(?: \([^)]*\))?$/su.test(passage)) return [passage];
  const parts: string[] = [];
  let from: number | null = null;
  for (const { index } of passage.matchAll(/["“”]/gu)) {
    if (opens(passage, index)) from ??= index + 1;
    else if (from !== null || parts.length === 0) {
      parts.push(passage.slice(from ?? 0, index));
      from = null;
    }
  }
  return from === null ? parts : [...parts, passage.slice(from)];
}

/** Whether these words stand in this quoted part as whole words, and nothing that turns them round was left out of their sentences. */
function saysIt(quoted: string, words: string): boolean {
  const text = plain(quoted).replace(/^"|"$/gu, '');
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + 1)) {
    const [before, after] = [text.slice(0, at), text.slice(at + words.length)];
    const isWhole = !/[\p{L}\p{N}]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after);
    const left = `${/[^.!?;]*$/u.exec(before)?.[0] ?? ''} ${/[.!?;]$/u.test(words) ? '' : (/^[^.!?;]*/u.exec(after)?.[0] ?? '')}`;
    if (isWhole && !TURNS_ROUND.test(left)) return true;
  }
  return false;
}

/** Why these are not the words of the person they are given to; null when a passage quotes them. */
export function quotationFault(
  { quote, by }: { readonly quote: string; readonly by: string },
  passages: readonly string[],
): string | null {
  const words = plain(quote).replace(/^"|"$/gu, '');
  if (ABOUT_THE_SPEAKER.test(quote))
    return `the passage tells this about ${by}; it is not what they said. Tell it, or quote their own words`;
  const quoted = passages.flatMap(quotedIn);
  if (quoted.some((part) => saysIt(part, words))) return null;
  if (quoted.some((part) => plain(part).includes(words)))
    return 'it leaves out words that change what was said. Quote the whole sentence';
  return passages.some((passage) => plain(passage).includes(words))
    ? `these are the words of the passage, not of ${by}. Quote only what stands between quotation marks in a passage`
    : 'this quotation is not word for word in the passages it cites';
}
