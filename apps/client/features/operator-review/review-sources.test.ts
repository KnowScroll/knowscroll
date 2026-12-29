import { fixtureDocument, fixtureShow } from './review-fixtures';
import { sourcesIndexOf } from './review-sources';

describe('where the cited passages go on the page', () => {
  const index = sourcesIndexOf(fixtureDocument, fixtureShow().parts);
  const [first] = fixtureDocument.paragraphs;

  it('puts a paragraph’s passages under it, named by its place and first words', () => {
    const [part] = index.under('p1');
    expect(part?.label).toBe(`Paragraph 1: ${first!.text.split(' ').slice(0, 6).join(' ')}…`);
    expect(part?.passages).toEqual([
      { quote: 'The coach carried the week’s money.', source: 'A labelled fixture page' },
    ]);
  });

  it('leaves a paragraph that cites nothing with no sources, and an unknown id with none', () => {
    expect(index.under('p3')).toEqual([]);
    expect(index.under('title')).toEqual([]);
  });

  it('keeps what no paragraph is for the end, in the order given', () => {
    expect(index.rest.map((part) => part.label)).toEqual(['title']);
  });
});
