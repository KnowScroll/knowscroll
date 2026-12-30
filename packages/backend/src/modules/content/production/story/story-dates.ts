/**
 * The dates in a story. The nine test stories that a reviewer would have read to the end had seven at most, and never more than two
 * paragraphs in a row that began with one. Two that were put down as a list of dates had eleven, one of them in seven paragraphs in a row.
 */
const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
/** A plural behind it makes it a number: "1905 bolts". */
const COUNTS = String.raw`(?! (?!(?:was|is|has|does|this|always|perhaps|sometimes)\b)\p{Ll}{2,}s\b)`;
/** After one of these it is a year, whatever comes behind it: "in 1905 ships came". */
const YEAR = String.raw`(?:(?<=\b(?:[Ii]n|[Bb]y|[Ss]ince|[Uu]ntil|[Aa]fter|[Bb]efore) )(?:1\d|20)\d\d|(?:(?<=\b[Mm]id-)|(?<![\d,.$£€-]))(?:1\d|20)\d\d${COUNTS})(?!\d|%|[,.]\d)`;
/**
 * "26 December 1900", "December 26", "July 2005", "in May", "a July morning", "Christmas Day", "1905", "the 1880s", "55 BC". From one year to
 * another is one stretch of time. A month without a day is a date only where May cannot be a verb.
 */
const DATE = [
  String.raw`(?<![\d,.$£€-])(?:1\d|20)\d\d(?:\s?[-–—]\s?| (?:and|to|until|or) )(?:(?:1\d|20)\d\d|\d\d)(?!\d|%|[,.]\d)`,
  String.raw`(?:1\d|20)\d0s`,
  `${DAY} ${MONTH}(?:,? \\d{4})?`,
  `${MONTH} ${DAY}\\b(?:,? \\d{4})?`,
  `${MONTH},? \\d{4}`,
  `(?<=\\b(?:[Ii]n|[Bb]y|[Oo]f|[Ss]ince|[Uu]ntil|[Ee]arly|[Ll]ate|[Tt]hat|[Tt]he) )${MONTH}`,
  `${MONTH} (?:morning|evening|night|afternoon|day)`,
  'Christmas(?: Day| Eve| night)',
  String.raw`\d{1,4} (?:BC|AD)`,
  YEAR,
].join('|');
const EVERY_DATE = new RegExp(String.raw`\b(?:${DATE})\b`, 'gu');
/**
 * It begins with the date itself, or with a few words that lead up to it: "By the end of October". After a "But" or a "So" the date belongs
 * to what came before, and nobody hears a list.
 */
const BEGINS = new RegExp(
  String.raw`^(?:(?:In|On|By|From|Around|About|Since|Until|At|Late|Early|That|During|One)\b[\p{L} ’'-]{0,30}?)?\b(?:${DATE})\b`,
  'u',
);

/** How many a whole story may have, and how many of its paragraphs may begin with one after another. The writer is asked for five at most. */
export const MOST_DATES = 7;
/** Two can be one moment: the day the ship was due and the day it came. */
export const MOST_DATES_ON_A_PAGE = 2;
const MOST_IN_A_ROW = 2;

export const datesIn = (text: string): readonly string[] => text.match(EVERY_DATE) ?? [];
export const beginsWithDate = (text: string): boolean => BEGINS.test(text);

/** The paragraphs that are one too many of those that begin with a date one after another. */
export function listedByDate(texts: readonly string[]): readonly number[] {
  let row = 0;
  return texts.flatMap((text, index) => {
    row = beginsWithDate(text) ? row + 1 : 0;
    if (row <= MOST_IN_A_ROW) return [];
    row = 0;
    return [index];
  });
}
