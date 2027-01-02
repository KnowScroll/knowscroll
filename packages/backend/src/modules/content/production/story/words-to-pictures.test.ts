import { describe, expect, it } from 'vitest';
import { pagesOf } from './pages.js';
import type { WrittenStory } from './story-writer.js';
import { readFit, type FitTask } from './words-to-pictures.js';

const told = (text: string, see: string) => ({ text, strong: [], cites: ['e1'], see });
const story: WrittenStory = {
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came first?'],
  paragraphs: [
    told('One.', 'A lamp.'),
    told('One more.', 'A door.'),
    { quote: 'Nobody came.', by: 'the keeper', strong: [], cites: ['e1'], see: '' },
    ...Array.from({ length: 7 }, (_, index) => told(`Page ${String(index)}.`, `Room ${String(index)}.`)),
  ],
};
const ALL = new Set(pagesOf(story).map(({ id }) => id));
const FIT: FitTask = { round: 'fit', may: ALL, mayGo: ALL, mustGo: new Set(), leastGone: 0 };
const read = (pages: object, more: object = {}, strictly = true, task: Partial<FitTask> = {}) =>
  readFit(JSON.stringify({ pages, ...more }), story, { ...FIT, ...task }, strictly);
const problems = (result: ReturnType<typeof read>): string =>
  result.ok ? '' : result.faults.map(({ problem }) => problem).join(' | ');

describe('the last hand on the words', () => {
  it('changes only the pages it names, and leaves out the ones it drops', () => {
    const result = read({
      p4: { text: 'Now it is dark.', strong: ['dark', 'the moon'], cites: ['e2'] },
      p5: null,
      // Some send a list with the one paragraph in it.
      p1: [{ text: 'It burns.', cites: ['e1'] }],
    });
    expect(result).toMatchObject({
      ok: true,
      value: { left: ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8', 'p9', 'p10'] },
    });
    expect(result.ok ? result.value.story.paragraphs.slice(0, 5) : []).toEqual([
      { text: 'It burns.', strong: [], cites: ['e1'], see: 'A lamp.' },
      story.paragraphs[1],
      story.paragraphs[2],
      { text: 'Now it is dark.', strong: ['dark'], cites: ['e2'], see: 'Room 0.' },
      story.paragraphs[5],
    ]);
  });
  it('keeps the beginning, the end and enough pages, and nobody rewrites a quotation', () => {
    expect(problems(read({ p10: null }))).toContain('the first and the last page have to stay');
    expect(problems(read({ p2: null, p4: null, p5: null, p6: null }))).toContain('6 pages are left');
    expect(read({ p3: { text: 'He said so.' } })).toMatchObject({ ok: true, value: { story } });
    expect(read({ p3: null })).toMatchObject({
      ok: true,
      value: { left: ['p1', 'p2', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] },
    });
  });
  it('sends back a page that got longer or heavier, and at last gives it its old words', () => {
    const long = { text: Array.from({ length: 40 }, () => 'dark').join(' ') };
    const heavy = {
      text: 'The compartment became more acidic, activating degradative enzymes that decomposed material.',
    };
    const right = { text: 'It is dark.' };
    expect(problems(read({ p4: long, p5: heavy, p6: right }))).toMatch(/longer than it was.*encyclopedia/u);
    const last = read({ p4: long, p5: heavy, p6: right, p10: null }, {}, false);
    expect(last.ok ? last.value.story.paragraphs.slice(3, 6).map((each) => 'text' in each && each.text) : []).toEqual([
      'Page 0.',
      'Page 1.',
      'It is dark.',
    ]);
    expect(last).toMatchObject({ value: { left: { length: 10 } } });
  });
  it('lets a page rest on what it rested on when nothing else is said', () => {
    const last = read({ p4: { text: 'It is dark.' }, p5: { text: 'It is over.', cites: [] } });
    expect(last.ok ? last.value.story.paragraphs.slice(3, 5).map(({ cites }) => cites) : []).toEqual([['e1'], []]);
  });
  it('changes no page that it was not asked to change', () => {
    const right = { text: 'It is dark.' };
    const result = read({ p4: right, p5: right }, {}, true, { may: new Set(['p5']) });
    expect(result.ok ? result.value.story.paragraphs.slice(3, 5) : []).toMatchObject([{ text: 'Page 0.' }, right]);
  });
  it('takes out as many pages as have to go, and only the ones that may', () => {
    const task = { mayGo: new Set(['p4', 'p6', 'p7']), leastGone: 2 };
    expect(problems(read({ p4: null }, {}, true, task))).toContain('1 pages went; at least 2 have to');
    expect(problems(read({ p4: null, p5: null, p6: null }, {}, true, task))).toBe('this page stays');
    expect(read({ p4: null, p6: null }, {}, true, task)).toMatchObject({
      ok: true,
      value: { left: ['p1', 'p2', 'p3', 'p5', 'p7', 'p8', 'p9', 'p10'] },
    });
    // The words that such an answer has for the other pages belong to a story that did not come about.
    expect(read({ p4: null, p5: null }, {}, false, task)).toMatchObject({ ok: false });
  });
  it('keeps no page that is wrong for one that only says too little', () => {
    const task = { mayGo: new Set(['p4', 'p6', 'p7']), mustGo: new Set(['p4']), leastGone: 2 };
    expect(problems(read({ p6: null, p7: null }, {}, true, task))).toBe('this page has to go: answer null for it');
    expect(read({ p6: null, p7: null }, {}, false, task)).toMatchObject({ ok: false });
    expect(read({ p4: null, p7: null }, {}, true, task)).toMatchObject({ ok: true, value: { left: { length: 8 } } });
  });
  it('understands an answer whose last bracket is missing, and a title that stands in the wrong place', () => {
    const reply = '{"pages": {"p4": {"text": "It is dark."}, "dek": "A steamer passed in the night."}';
    expect(readFit(reply, story, FIT, true)).toMatchObject({
      ok: true,
      value: { story: { dek: 'A steamer passed in the night.' } },
    });
  });
});
