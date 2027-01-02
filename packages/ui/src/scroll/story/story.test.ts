import { quotedWords, rowKindsOf, runsOf } from './story';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { readScroll } from '@knowscroll/scroll-model';

test('strong words are set apart where they stand, in any order they are given', () => {
  expect(runsOf('It could make money before it could keep it.', ['keep it', 'make money'])).toEqual([
    { text: 'It could ', strong: false },
    { text: 'make money', strong: true },
    { text: ' before it could ', strong: false },
    { text: 'keep it', strong: true },
    { text: '.', strong: false },
  ]);
});

test('a text without strong words is one run', () => {
  expect(runsOf('It came up.', [])).toEqual([{ text: 'It came up.', strong: false }]);
});

test('the runs of every paragraph make up its text', () => {
  const read = readScroll(manchester);
  if (read.kind !== 'valid') throw new Error('the fixture is not a Scroll');
  for (const paragraph of read.scroll.paragraphs)
    if (paragraph.kind === 'told')
      expect(
        runsOf(paragraph.text, paragraph.strong)
          .map((run) => run.text)
          .join(''),
      ).toBe(paragraph.text);
});

test('a few words are set large, a quotation and the last paragraph in their own way', () => {
  const told = (text: string) => ({ kind: 'told' as const, id: 'p1', text, strong: [] });
  const quote = { kind: 'quote' as const, id: 'p2', text: 'It is dark.', by: 'A guest' };
  const long = 'By 1853 the city had one hundred and eight mills.';
  expect(rowKindsOf({ paragraphs: [told('By 1853 it had 108 cotton mills.'), told(long), quote, told(long)] })).toEqual(
    ['short', 'told', 'quote', 'last'],
  );
});

test('a quotation carries its marks and keeps the space after each word', () => {
  expect(quotedWords('It is dark.')).toEqual(['“It ', 'is ', 'dark.”']);
});
