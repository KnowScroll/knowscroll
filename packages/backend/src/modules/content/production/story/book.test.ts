import { describe, expect, it } from 'vitest';
import { retold, verdictsOf, type Book } from './book.js';
import type { Unproven } from './fact-check.js';
import { GOOD, IDS, STAGED, STORY, told } from './finish-story.fixture.js';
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
  it('stays as long as its sentence is told on its page, whoever lets it pass later', () => {
    const [ran, stayed] = ['They ran away.', 'They stayed there.'];
    const paragraphs = STORY.paragraphs.map((each, at) => (at === 3 ? told(3, `${ran} ${stayed}`) : each));
    const story = { ...STORY, paragraphs };
    const inWords = doubtsOf([found(3, ran), found(3, stayed), found('title', STORY.title)], IDS);
    const before = book({}, { story, pages: pagesOf(story), doubts: inWords });
    // The page before it goes, one of its two sentences changes, and so does the title.
    const now = {
      ...story,
      title: 'The cold lamp',
      paragraphs: paragraphs.flatMap((each, at) =>
        at === 2 ? [] : [at === 3 ? told(3, `They walked away. ${stayed}`) : each],
      ),
    };
    const after = retold(
      before,
      now,
      IDS.filter((id) => id !== 'p3'),
    );
    expect(Object.entries(after?.doubts ?? {}).map(([id, all]) => [id, all.map(({ sentence }) => sentence)])).toEqual([
      ['p3', [stayed]],
    ]);
    const same = retold(before, story, IDS);
    expect(same?.doubts).toEqual(inWords);
  });
  it('goes with its sentence to another page, also when its own page is gone', () => {
    const ran = 'They ran away.';
    const story = { ...STORY, paragraphs: STORY.paragraphs.map((each, at) => (at === 3 ? told(3, ran) : each)) };
    const before = book({}, { story, pages: pagesOf(story), doubts: doubtsOf([found(3, ran)], IDS) });
    const paragraphs = story.paragraphs.flatMap((each, at) =>
      at === 3 ? [] : [at === 5 ? told(5, `Nobody came. ${ran}`) : each],
    );
    const after = retold(
      before,
      { ...story, paragraphs },
      IDS.filter((id) => id !== 'p4'),
    );
    expect(Object.keys(after?.doubts ?? {})).toEqual(['p5']);
  });
});

describe('a story with too many bad pictures', () => {
  it('loses as many pages as make it fit to be released', () => {
    expect(mayGoFrom(book({ p4: wrong }))).toEqual({
      mayGo: new Set(['p4']),
      mustGo: new Set(['p4']),
      leastGone: 1,
    });
  });
  it('loses the ones that are wrong, and of the weak ones only as many as it may not have', () => {
    const pages = (...weakOnes: string[]) =>
      mayGoFrom(book({ p4: wrong, ...Object.fromEntries(weakOnes.map((id) => [id, weak])) }));
    expect(pages('p5', 'p6')).toEqual({ mayGo: new Set(['p4']), mustGo: new Set(['p4']), leastGone: 1 });
    expect(pages('p1', 'p5', 'p6')).toEqual({
      mayGo: new Set(['p4', 'p5', 'p6']),
      mustGo: new Set(['p4']),
      leastGone: 2,
    });
  });
  it('loses none when it stays unfit without them', () => {
    // The first and the last page never go, and of these nine only two can.
    expect(mayGoFrom(book({ p1: wrong, p4: weak })).leastGone).toBe(0);
    expect(mayGoFrom(book({ p4: wrong, p5: wrong })).leastGone).toBe(2);
    expect(mayGoFrom(book({ p4: wrong, p5: wrong, p6: wrong })).leastGone).toBe(0);
  });
});
