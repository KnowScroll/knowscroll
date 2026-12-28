/** Finds out whether the words of a picture are the words of the text. A picture may not know anything that the text does not say. */
const SMALL = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
] as const;
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'] as const;

const plain = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’']/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const SCALES: Readonly<Record<string, number>> = {
  hundred: 100,
  thousand: 1000,
  million: 1_000_000,
  billion: 1_000_000_000,
};

/** The numbers that are written as words, each one whole: "eighty-one" is 81 and neither 80 nor 1. */
function spelledNumbers(words: readonly string[]): readonly number[] {
  const found: number[] = [];
  /** What stands before the last thousand or million, and what has come since; null outside a number. */
  let before = 0;
  let since: number | null = null;
  const end = (): void => {
    if (since !== null || before > 0) found.push(before + (since ?? 0));
    before = 0;
    since = null;
  };
  for (const word of words) {
    const small = SMALL.findIndex((name) => name === word);
    const tens = TENS.findIndex((name) => name === word);
    const scale = SCALES[word];
    if (small !== -1 || tens !== -1) {
      const value = small === -1 ? (tens + 2) * 10 : small;
      const room = since === null || (since > 0 && since % (value < 10 ? 10 : 100) === 0 && since !== 10);
      if (!room) end();
      since = (since ?? 0) + value;
    } else if (scale === 100) since = (since ?? 1) * 100;
    else if (scale !== undefined) {
      before = (before + (since ?? 1)) * scale;
      since = null;
    } else if (word !== 'and' || since === null || since % 100 !== 0) end();
  }
  end();
  return found;
}

/** The numbers in a text, written in digits: "1,819" is 1819, "twenty-one" is 21, "a hundred" is 100, "1.5 million" is 1500000. */
export function numbersIn(text: string): ReadonlySet<string> {
  const numbers = new Set<string>();
  for (const [, written = '', scale] of text.matchAll(/(\d[\d,.]*)(?:\s+(hundred|thousand|million|billion)\b)?/giu)) {
    const digits = written.replace(/[,.]+$/u, '').replace(/,(?=\d{3}(?!\d))/gu, '');
    const times = SCALES[scale?.toLowerCase() ?? ''];
    numbers.add(times === undefined ? digits : String(Math.round(Number(digits) * times)));
  }
  const words = plain(text.replace(/\d[\d,.]*(?:\s+(?:hundred|thousand|million|billion)\b)?/giu, ' . ')).split(' ');
  for (const number of spelledNumbers(words)) numbers.add(String(number));
  return numbers;
}

export function saysNumber(text: string, number: string): boolean {
  const digits = /\d[\d,.]*/u.exec(number)?.[0].replace(/,/gu, '').replace(/\.$/u, '');
  return digits !== undefined && numbersIn(text).has(digits);
}

/** Every word of `words` stands in the text, in any order. */
export function saysWords(text: string, words: string): boolean {
  const said = new Set(plain(text).split(' '));
  const numbers = numbersIn(text);
  return plain(words)
    .split(' ')
    .every((word) => said.has(word) || numbers.has(word));
}
