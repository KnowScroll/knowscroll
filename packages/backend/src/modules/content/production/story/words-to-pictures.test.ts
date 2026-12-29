import { describe, expect, it } from 'vitest';
import { pagesOf } from './pages.js';
import type { WrittenStory } from './story-writer.js';
import { readFit } from './words-to-pictures.js';

const told = (text: string, see: string) => ({ text, strong: [], cites: ['e1'], see });
const story: WrittenStory = {
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came first?'],
  paragraphs: [
    told('One.', 'A lamp.'),
    told('One more.', 'the same'),
    { quote: 'Nobody came.', by: 'the keeper', strong: [], cites: ['e1'], see: '' },
    ...Array.from({ length: 7 }, (_, index) => told(`Page ${String(index)}.`, `Room ${String(index)}.`)),
  ],
};
const read = (pages: object, more: object = {}) => readFit(JSON.stringify({ pages, ...more }), story);
const problems = (result: ReturnType<typeof read>): string =>
  result.ok ? '' : result.faults.map(({ problem }) => problem).join(' | ');

describe('the last hand on the words', () => {
  it('changes only the pages it names, and leaves out the ones it drops', () => {
    expect(pagesOf(story).map(({ id }) => id)).toEqual(['p1', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']);
    const result = read({
      p4: [{ text: 'Now it is dark.', strong: ['dark', 'the moon'], cites: ['e2'] }, { text: 'They wait.' }],
      p5: null,
      p1: [{ text: 'It burns.', cites: ['e1'] }],
    });
    expect(result).toMatchObject({ ok: true, value: { left: ['p1', 'p3', 'p4', 'p6', 'p7', 'p8', 'p9', 'p10'] } });
    expect(result.ok ? result.value.story.paragraphs.slice(0, 5) : []).toEqual([
      { text: 'It burns.', strong: [], cites: ['e1'], see: 'A lamp.' },
      story.paragraphs[2],
      { text: 'Now it is dark.', strong: ['dark'], cites: ['e2'], see: 'Room 0.' },
      { text: 'They wait.', strong: [], cites: [], see: 'the same' },
      story.paragraphs[5],
    ]);
  });
  it('keeps the beginning, the end and enough pages, and nobody rewrites a quotation', () => {
    expect(problems(read({ p10: null }))).toContain('the first and the last page have to stay');
    expect(problems(read({ p4: null, p5: null, p6: null }))).toContain('6 pages are left');
    expect(problems(read({ p3: [{ text: 'He said so.' }] }))).toContain('a quotation stays');
    expect(problems(read({ p2: [{ text: 'It burns.' }] }))).toContain('no such page');
    expect(read({ p3: null })).toMatchObject({ ok: true });
  });
});
