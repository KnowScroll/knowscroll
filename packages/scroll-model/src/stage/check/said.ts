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

/** The numbers in a text, written in digits: "1,819" is 1819, "twenty-one" is 21, "a hundred" is 100. */
export function numbersIn(text: string): ReadonlySet<string> {
  const numbers = new Set<string>();
  for (const match of text.matchAll(/\d[\d,.]*/gu)) {
    const digits = match[0].replace(/[,.]+$/u, '').replace(/,(?=\d{3}\b)/gu, '');
    numbers.add(digits);
  }
  const words = plain(text).split(' ');
  words.forEach((word, index) => {
    const small = SMALL.findIndex((name) => name === word);
    if (small !== -1) numbers.add(String(small));
    const tens = TENS.findIndex((name) => name === word);
    if (tens !== -1) {
      const ones = SMALL.findIndex((name) => name === words[index + 1]);
      numbers.add(String((tens + 2) * 10));
      if (ones > 0 && ones < 10) numbers.add(String((tens + 2) * 10 + ones));
    }
    if (word === 'hundred') numbers.add('100');
    if (word === 'thousand') numbers.add('1000');
  });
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
