import { describe, expect, it } from 'vitest';
import { verdictsOf, type Book } from './book.js';
import type { Unproven } from './fact-check.js';
import { GOOD, IDS, STAGED, STORY } from './finish-story.fixture.js';
import { mayGoFrom } from './fit-words.js';
import { pagesOf } from './pages.js';
import type { Verdicts } from './picture-check.js';
import { doubtsOf } from './safe-words.js';

const book = (verdicts: Verdicts, more: Partial<Book> = {}): Book => ({
  ...STAGED,
  story: STORY,
  pages: pagesOf(STORY),
  verdicts: { ...Object.fromEntries(IDS.map((id) => [id, GOOD()])), ...verdicts },
  doubts: {},
  ...more,
});
const weak = { verdict: 'weak' as const, why: 'Beside the point.', do: 'A lamp.' };
const wrong = { verdict: 'false' as const, why: 'It is lit.', do: 'A dark lamp.' };

describe('what is in doubt on one page', () => {
  const found = (at: Unproven['sentence']['at'], words: string): Unproven => ({
    sentence: { at, number: 1, text: words, cites: [] },
    words,
    problem: 'No passage says so.',
  });
  const doubts = doubtsOf([found('title', 'three men'), found('dek', 'a storm'), found(0, 'they ran')], IDS);

  it('is told whole: the title, the line under it and the first words stand on the same page', () => {
    const { p1, p2 } = verdictsOf(book({}, { doubts }));
    expect(p1?.verdict).toBe('false');
    for (const words of ['three men', 'a storm', 'they ran']) expect(p1?.why).toContain(`"${words}"`);
    expect(p2).toEqual(GOOD());
  });
  it('does not hide what is wrong with the picture', () => {
    const { p1 } = verdictsOf(book({ p1: weak }, { doubts }));
    expect(p1).toMatchObject({ verdict: 'false', do: weak.do });
    expect(p1?.why).toMatch(/^Beside the point\. .*three men/u);
  });
});

describe('a story with too many bad pictures', () => {
  it('loses as many pages as make it fit to be released', () => {
    expect(mayGoFrom(book({ p4: wrong }))).toEqual({ mayGo: new Set(['p4']), mustGo: 1 });
  });
  it('loses none when it stays unfit without them', () => {
    // The first and the last page never go, and of these nine only two can.
    expect(mayGoFrom(book({ p1: wrong, p4: weak })).mustGo).toBe(0);
    expect(mayGoFrom(book({ p4: wrong, p5: wrong })).mustGo).toBe(2);
    expect(mayGoFrom(book({ p4: wrong, p5: wrong, p6: wrong })).mustGo).toBe(0);
  });
});
