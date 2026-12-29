import { unstatedSpelledFigures } from './spelled-figures.js';

/** The words a passage puts after a figure ("8.3 million"). */
type Magnitude = 'thousand' | 'million' | 'billion' | 'trillion';
const isMagnitude = (word: string): word is Magnitude => /^(?:thousand|million|billion|trillion)$/u.test(word);

/** Runs of Unicode numbers (digits, vulgar fractions such as ⅜, superscripts, Roman numerals), with `.` or `,` between them. */
const NUMERALS = /\p{N}+(?:[.,]\p{N}+)*/gu;

/**
 * How a passage writes one figure (D-208). A figure is read as a passage writes
 * it, so the passage is read the way a person reads it: thousands separators are dropped from both
 * sides, a word may follow after a space or a hyphen ("8.3 million", "8.3-million"), and anything that
 * scales a figure without being one of the four magnitude words ("8.3m", "8.3bn", "8.3 crore") or that
 * makes the figure one end of a range ("8 to 10 million") is a way of writing it that a value cannot
 * state, so a point resting on it is refused.
 */
type Reading = 'bare' | 'unknown' | Magnitude;

/** Words and letters that scale a figure but are not one of the four magnitude words. */
const UNKNOWN_SCALERS = new Set([
  'k',
  'm',
  'mn',
  'mm',
  'b',
  'bn',
  'tn',
  't',
  'cr',
  'crore',
  'crores',
  'lakh',
  'lakhs',
  'lac',
  'lacs',
]);

/** A number as a passage writes it: digits with thousands separators and a decimal part, never ending in a comma or a point. */
const NUMBER = /(?<![\p{L}\p{N}.,])\d+(?:,\d{3})*(?:\.\d+)?(?![\p{N}])/gu;
const FIGURE = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const RANGE_AFTER = new RegExp(String.raw`^\s*(?:to|‒|–|—|-|−)\s*(${FIGURE})`, 'iu');
const RANGE_BEFORE = new RegExp(String.raw`(${FIGURE})\s*(?:to|‒|–|—|-|−)\s*$`, 'iu');

/** The figure as a number text: no thousands separators. */
const plainFigure = (text: string): string => text.replaceAll(',', '');

/** A times sign, as a passage writes one before a power of ten (a letter x only when it stands alone). */
const TIMES = String.raw`(?:[×*·⋅]|(?<!\p{L})[xX](?!\p{L}))`;
/** What makes a figure a power of ten's coefficient: "×10−7", "× 10^7", "x10⁷", "·10-7", "e-7", "E+30". */
const SCIENTIFIC_AFTER = new RegExp(
  String.raw`^\s*(?:${TIMES}\s*10\s*(?:\^\s*[-−+]?\s*\d|[-−+]?\d|[⁰¹²³⁴-⁹⁺⁻])|[eE][-+−]?\d)`,
  'u',
);
/** The "10" of a power of ten, and its exponent, which are numbers in their own right to the tokeniser. */
const POWER_BEFORE = new RegExp(String.raw`${TIMES}\s*10\s*\^?\s*[-−+]?\s*$`, 'u');
const TEN_BEFORE = new RegExp(String.raw`${TIMES}\s*$`, 'u');
const EXPONENT_AFTER = /^\s*(?:\^|[-−+]?\d|[⁰¹²³⁴-⁹⁺⁻])/u;

/**
 * What follows a figure: nothing that scales it, a magnitude word (after a space or a hyphen, or attached),
 * or a scaler that is none of the four, which a power of ten is ("1.5×10−7 m" is not 1.5).
 */
function readingAfter(text: string, end: number): Reading {
  if (SCIENTIFIC_AFTER.test(text.slice(end))) return 'unknown';
  const word = /^[\s\u00a0-]*(\p{L}+)/u.exec(text.slice(end))?.[1]?.toLowerCase();
  if (word === undefined) return 'bare';
  if (isMagnitude(word)) return word;
  return UNKNOWN_SCALERS.has(word) ? 'unknown' : 'bare';
}

interface Occurrence {
  /** Where the figure starts in the text it was found in. */
  readonly index: number;
  readonly reading: Reading;
  /** A minus sign stands before the figure ("-3.8", "−3.8"); a hyphen or dash between two figures is a range, not a sign. */
  readonly negative: boolean;
  /** For one end of a range ("8 to 10 million"), the other end. The word after the range scales both ends. */
  readonly otherEnd?: string;
}

/**
 * The spellings of a minus sign a passage may use before a figure: the hyphen-minus, the Unicode minus (U+2212, which research
 * pages write: "−70 mV"), the figure dash (U+2012) and the en dash (U+2013). They all read as the same sign.
 */
const MINUS_SIGN = String.raw`[-\u2212\u2012\u2013]`;
const LEADING_MINUS = new RegExp(String.raw`^${MINUS_SIGN}`, 'u');
const MINUS_BEFORE = new RegExp(MINUS_SIGN, 'u');

/** Whether a minus sign, and not a hyphen in a word or a dash in a range, stands just before the figure at `index`. */
function isNegative(text: string, index: number): boolean {
  if (!MINUS_BEFORE.test(text.charAt(index - 1))) return false;
  return index < 2 || !/[\p{L}\p{N}]/u.test(text.charAt(index - 2));
}

/**
 * Every way the cited passages write `figure`. A figure that starts with a minus sign (any spelling of it: "-70", "−70") is
 * written only where a passage puts a minus sign before it, whichever spelling the passage uses; a figure with no sign is read
 * wherever its digits are, as it always was (the prose rule compares the signs itself, `unstatedFigures`).
 */
export function readingsOf(figure: string, quotes: readonly string[]): readonly Occurrence[] {
  const signed = LEADING_MINUS.test(figure);
  const digits = signed ? figure.slice(1) : figure;
  const found: Occurrence[] = [];
  for (const quote of quotes)
    for (const match of quote.matchAll(NUMBER)) {
      if (plainFigure(match[0]) !== digits) continue;
      const end = match.index + match[0].length;
      const negative = isNegative(quote, match.index);
      if (signed && !negative) continue;
      // The "10" and the exponent of a power of ten are part of the scaled figure, never a figure of their own.
      const lead = quote.slice(0, match.index);
      if (
        POWER_BEFORE.test(lead) ||
        (digits === '10' && TEN_BEFORE.test(lead) && EXPONENT_AFTER.test(quote.slice(end)))
      ) {
        found.push({ index: match.index, reading: 'unknown', negative });
        continue;
      }
      const next = RANGE_AFTER.exec(quote.slice(end));
      const before = RANGE_BEFORE.exec(quote.slice(0, match.index));
      if (next?.[1] !== undefined)
        found.push({
          index: match.index,
          reading: readingAfter(quote, end + next[0].length),
          otherEnd: plainFigure(next[1]),
          negative,
        });
      else if (before?.[1] !== undefined)
        found.push({
          index: match.index,
          reading: readingAfter(quote, end),
          otherEnd: plainFigure(before[1]),
          negative,
        });
      else found.push({ index: match.index, reading: readingAfter(quote, end), negative });
    }
  return found;
}

/** Digits the matcher above does not read: fractions such as ½, superscripts and the digits of other scripts. */
const OTHER_NUMERALS = /\p{N}/gu;
const ASCII_DIGITS = /[0-9]/u;

/**
 * The figures of a text that the passages do not state the way the text writes them (D-208, D-302), in order and without
 * repeats. A figure is
 * the number as a person reads it (thousands separators dropped, the decimal part kept, a minus sign kept: "-3.8" is not
 * "3.8"), and it is stated when some passage writes that same figure the same way: with the same word after it
 * ("1.25 million" is not "1.25"), the same other end of a range, or the same notation. A figure no passage holds is
 * unstated, and so is one that the passages only ever write another way. A numeral the matcher cannot read is stated only when
 * a passage holds it character for character, so it cannot slip past as a word.
 *
 * A number written in words is a figure too when it is a magnitude word (hundred to trillion: "a million") or number words
 * with a unit ("one point two five million metres"): it is stated only when a passage holds the same words
 * (`unstatedSpelledFigures`). "One clear example" and "two bulges" are words.
 */
export function unstatedFigures(text: string, passages: readonly string[]): readonly string[] {
  const unstated = new Set<string>();
  for (const match of text.matchAll(NUMBER)) {
    const figure = plainFigure(match[0]);
    const stated = readingsOf(figure, passages);
    const unmatched = readingsOf(figure, [text]).filter(
      (way) =>
        !stated.some(
          (entry) =>
            entry.reading === way.reading && entry.otherEnd === way.otherEnd && entry.negative === way.negative,
        ),
    );
    for (const way of unmatched) unstated.add(way.negative ? `-${figure}` : figure);
  }
  for (const [token] of text.matchAll(NUMERALS)) {
    for (const numeral of token.match(OTHER_NUMERALS) ?? [])
      if (!ASCII_DIGITS.test(numeral) && !passages.some((passage) => passage.includes(numeral))) unstated.add(numeral);
  }
  for (const spelled of unstatedSpelledFigures(text, passages)) unstated.add(spelled);
  return [...unstated];
}
