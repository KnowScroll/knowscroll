import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { needsAnotherLook } from './better-words.js';
import type { Book } from './book.js';
import { pagesOf } from './pages.js';

const bookOf = (text: string, verdict: 'good' | 'weak' = 'good'): Book => {
  const story = {
    title: 'The lamp',
    dek: 'It burned on a rock.',
    questions: ['Who came?'],
    paragraphs: [{ text, strong: [], cites: ['e1'], see: '' }],
  };
  const staging = { language: STAGE_LANGUAGE_VERSION, thread: 'lamp', drawings: [], stages: [] } as unknown as Staging;
  const verdicts = { p1: { verdict, why: '', do: '' } };
  return { story, pages: pagesOf(story), staging, seen: {}, verdicts, sketched: {}, doubts: {} };
};
const looksAgain = (old: string, now: string, verdict?: 'weak'): boolean => {
  const after = bookOf(now);
  return needsAnotherLook({ before: bookOf(old, verdict), after, from: ['p1'] })(after.pages[0]!);
};

describe('whether a picture that was right is looked at once more', () => {
  const LAMP = 'The keepers climbed the tower, and the great lamp was lit over the dark water.';
  it.each([
    ['nothing changed', LAMP, LAMP, false],
    ['half a sentence is new', LAMP, LAMP.replace('The', 'That night the'), false],
    ['it says the opposite now', LAMP, LAMP.replace('was lit', 'was not lit'), true],
    ['it says the opposite in one word', LAMP, LAMP.replace('was lit', 'wasn’t lit'), true],
    [
      'a small word turned it',
      'The keepers saw that the lamp went on.',
      'The keepers saw that the lamp went out.',
      true,
    ],
    [
      'there are more of them',
      'Two keepers climbed the tower at night.',
      'Three keepers climbed the tower at night.',
      true,
    ],
    [
      'much more is told',
      'Nobody came down.',
      'Nobody came down. The great ship burned in the harbour while the town watched.',
      true,
    ],
    ['it is another moment', LAMP, 'A steamer passed in the evening, and its captain wrote a note.', true],
  ])('when %s', (_, old, now, again) => {
    expect(looksAgain(old, now)).toBe(again);
  });

  it('always when the picture was not right before', () => {
    expect(looksAgain(LAMP, `${LAMP} Nobody slept.`, 'weak')).toBe(true);
  });
});
