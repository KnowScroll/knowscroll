import { describe, expect, it } from 'vitest';
import { withPagesBack } from './mix-words.js';
import type { WrittenStory } from './story-writer.js';

const story = (...texts: string[]): WrittenStory => ({
  title: 'The lamp on the rock',
  dek: 'Three men kept a light.',
  questions: ['Who came first?'],
  paragraphs: texts.map((text) => ({ text, strong: [], cites: ['e1'], see: text })),
});
const texts = ({ paragraphs }: Pick<WrittenStory, 'paragraphs'>): string[] =>
  paragraphs.map((each) => ('text' in each ? each.text : each.quote));

const OLD = story(
  'A storm took the lamp.',
  'Henry Winstanley had lost two ships on that rock.',
  'He climbed the wet steps with a lantern.',
  'The sea was calm again.',
);

describe('a story of which one page gets its old words back', () => {
  it('keeps every other page as it is told now when nothing is lost by that', () => {
    const now = {
      story: story('A storm took it.', 'Winstanley had lost ships there.', 'He climbed up.'),
      left: ['p1', 'p2', 'p3'],
    };
    const { left, back, ...mix } = withPagesBack(OLD, now, ['p3']);
    expect(texts(mix)).toEqual([
      'A storm took it.',
      'Winstanley had lost ships there.',
      'He climbed the wet steps with a lantern.',
    ]);
    expect([left, [...back]]).toEqual([['p1', 'p2', 'p3'], ['p3']]);
  });

  it('takes back the page that went when only that one named somebody', () => {
    const now = {
      story: story('A storm took the lamp.', 'Winstanley climbed the steps.', 'The sea was calm.'),
      left: ['p1', 'p3', 'p4'],
    };
    const { left, ...mix } = withPagesBack(OLD, now, ['p3']);
    expect(left).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(texts(mix)[1]).toContain('Winstanley');
    expect(texts(mix)[3]).toBe('The sea was calm.');
  });

  it('takes back the page that went when the old words lean on it, though somebody is named again later', () => {
    const later = story('A storm took the lamp.', 'He climbed up.', 'Henry Winstanley had lost ships.');
    const { left } = withPagesBack(OLD, { story: later, left: ['p1', 'p3', 'p4'] }, ['p3']);
    expect(left).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('takes back the page beside it when a thing had moved from one to the other', () => {
    const now = {
      story: story(
        'A storm took the lamp, and the ships.',
        'He was Henry Winstanley.',
        'He climbed up.',
        'It was calm.',
      ),
      left: ['p1', 'p2', 'p3', 'p4'],
    };
    const { back, ...mix } = withPagesBack(OLD, now, ['p1']);
    expect([...back]).toEqual(['p1', 'p2']);
    expect(texts(mix)).toEqual([texts(OLD)[0], texts(OLD)[1], 'He climbed up.', 'It was calm.']);
  });

  it('misses no word that tells nothing by itself', () => {
    const now = {
      story: story('Again a storm took the lamp.', 'Henry Winstanley lost two ships.', 'He climbed.', 'It was calm.'),
      left: ['p1', 'p2', 'p3', 'p4'],
    };
    expect([...withPagesBack(OLD, now, ['p1']).back]).toEqual(['p1']);
  });

  it('is the story of now when no page is wrong', () => {
    const now = { story: story('A storm.', 'It was calm.'), left: ['p1', 'p4'] };
    expect(withPagesBack(OLD, now, [])).toMatchObject({ paragraphs: now.story.paragraphs, left: now.left });
  });
});
