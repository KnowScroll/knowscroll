import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import type { Ask } from './ask.js';
import { sentencesOf } from './fact-check.js';
import { finishStory } from './finish-story.js';
import type { StoryResearch, ToldStory } from './make-story.js';
import { pagesOf } from './pages.js';
import type { StagedPages } from './stage-story.js';
import type { WrittenStory } from './story-writer.js';

const research: StoryResearch = {
  brief: 'Three keepers',
  passages: [{ handle: 'e1', text: 'The lamp was dark.', claimId: 'c1', pageId: 'page-1' }],
  pages: [{ url: 'https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse' }],
};
const LETTERS = 'bdfgklmnprst';
/** Thirty words that no other paragraph has. */
const filler = (index: number): string =>
  `${Array.from({ length: 30 }, (_, at) => `${LETTERS[index] ?? ''}a${LETTERS[at % 12] ?? ''}o`).join(' ')}.`;
const told = (index: number, see = `Room ${String(index)}.`) => ({ text: filler(index), strong: [], cites: [], see });
/** Nine pages; under the second stand two paragraphs. */
const STORY: WrittenStory = {
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came first?'],
  paragraphs: [told(0), told(1), told(2, 'the same'), ...[3, 4, 5, 6, 7, 8, 9].map((index) => told(index))],
};
const TOLD: ToldStory = {
  plan: {
    thread: { object: 'the lamp', opens: 'It burns.', closes: 'It is dark.', cites: ['e1'] },
    beats: [],
    inside: null,
  } as unknown as ToldStory['plan'],
  story: STORY,
};
const IDS = pagesOf(STORY).map(({ id }) => id);
/** Somebody else beside the lamp on every page, so that no picture is the one before. */
const LOOKS = ['king', 'queen', 'monk', 'cook', 'boy', 'sailor', 'scientist', 'gentleman', 'lady'] as const;
const STAGED: StagedPages = {
  staging: {
    language: STAGE_LANGUAGE_VERSION,
    thread: 'lamp',
    colour: 'yellow',
    drawings: [],
    stages: [IDS.slice(0, 5), IDS.slice(5)].map((ids) => ({
      kind: 'scene',
      place: 'study',
      light: 'night',
      weather: 'clear',
      moon: 'none',
      things: {
        lamp: { is: 'lamp', state: 'lit' },
        ...Object.fromEntries(ids.map((p) => [p, { is: 'person', look: LOOKS[IDS.indexOf(p)] }])),
      },
      beats: ids.map((p) => ({ p, shot: 'meet', left: 'lamp', right: p })),
    })) as unknown as Staging['stages'],
  },
  seen: { p4: { see: 'a lamp', unclear: '' } },
  verdicts: {
    ...Object.fromEntries(IDS.map((id) => [id, GOOD()])),
    p5: { verdict: 'false', why: 'It is lit.', do: '' },
  },
  sketched: {},
};
function GOOD() {
  return { verdict: 'good' as const, why: '', do: '' };
}
const NOTHING_WRONG = '{"times": [], "who": [], "claims": [], "wrong": []}';

/** The model answers from a script; every sentence is proven but the ones that hold the word "afraid". */
function scripted(fit: object, last: (ids: readonly string[], step: string) => object, refit: object = { pages: {} }) {
  const asked: string[] = [];
  const requests = new Map<string, string>();
  const ask: Ask = (asking, { user }) => {
    // Both readers of the pictures say the same here.
    const step = asking.replace(/-strict$/u, '');
    if (step === asking) asked.push(step);
    requests.set(step, user);
    if (step === 'fit') return Promise.resolve(JSON.stringify(fit));
    if (step === 'refit') return Promise.resolve(JSON.stringify(refit));
    if (step.startsWith('expert-')) return Promise.resolve(NOTHING_WRONG);
    if (step.startsWith('mended')) return Promise.resolve('{"paragraphs": {}}');
    if (step.startsWith('right-')) {
      const ids = /One verdict for each of: (.*)\./u.exec(user)?.[1]?.split(', ') ?? [];
      return Promise.resolve(JSON.stringify(last(ids, step)));
    }
    const sentences = [...user.matchAll(/^\{"n":(\d+),.*$/gmu)].map(([line, number]) =>
      line.includes('afraid')
        ? { n: Number(number), verdict: 'not-said', words: 'were afraid', problem: 'No passage tells what they felt.' }
        : { n: Number(number), verdict: 'loose' },
    );
    return Promise.resolve(JSON.stringify({ sentences }));
  };
  return { ask, asked, requests };
}
const beatsIn = ({ stages }: Staging): readonly { readonly p: string }[] => stages.flatMap(({ beats }) => [...beats]);
const allGood = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, { verdict: 'good' }]));

describe('the last hand on a story', () => {
  it('tells each page as the moment its picture shows, proves it again, and gives every paragraph its picture', async () => {
    const fit = { pages: { p5: null, p6: [{ text: 'The lamp was dark.', cites: ['e1'] }] } };
    const { ask, asked, requests } = scripted(fit, allGood);
    const { told: now, staging, verdicts } = await finishStory(ask, research, TOLD, STAGED);
    expect(requests.get('fit')).toContain('Somebody who does not know the story sees: a lamp');
    expect(requests.get('fit')).toContain('wrong: false: It is lit.');
    expect(now.story.paragraphs.map(({ see }) => see)).toEqual([
      'Room 0.',
      'Room 1.',
      'the same',
      'Room 3.',
      'Room 5.',
      'Room 6.',
      'Room 7.',
      'Room 8.',
      'Room 9.',
    ]);
    const beats = beatsIn(staging);
    expect(beats.map(({ p }) => p)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
    expect(beats[2]).toEqual({ p: 'p3', shot: 'hold' });
    expect(Object.keys(verdicts)).toEqual(['p1', 'p2', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
    expect(asked).toEqual([
      'fit',
      'facts-fitted',
      'expert-one-facts-fitted',
      'expert-two-facts-fitted',
      'right-fitted',
    ]);
  });

  it('gives a page its old words back when the new ones cannot be proven, and leaves the others new', async () => {
    const fit = {
      pages: {
        p6: [{ text: 'They were afraid.', cites: ['e1'] }],
        p10: [{ text: 'The lamp was dark.', cites: ['e1'] }],
      },
    };
    const { ask, asked } = scripted(fit, allGood);
    const { told: now, staging } = await finishStory(ask, research, TOLD, STAGED);
    expect(asked).toContain('mended-fitted');
    expect(now.story.paragraphs[5]).toEqual(STORY.paragraphs[5]);
    expect(now.story.paragraphs[9]).toMatchObject({ text: 'The lamp was dark.' });
    expect(beatsIn(staging)).toHaveLength(10);
  });

  it('asks once more about the pages that still do not fit, and only about these', async () => {
    const wrong = { p4: { verdict: 'false', why: 'It burns.' } };
    const refit = { pages: { p4: null, p6: [{ text: 'Never told.', cites: [] }] } };
    const { ask, asked, requests } = scripted(
      { pages: {} },
      (ids, step) => ({ ...allGood(ids), ...(step === 'right-fitted' ? wrong : {}) }),
      refit,
    );
    const { told: now } = await finishStory(ask, research, TOLD, STAGED);
    expect(requests.get('refit')).toContain('wrong: false: It burns.');
    expect(now.story.paragraphs.map((each) => each.see)).not.toContain('Room 3.');
    expect(sentencesOf(now.story).some(({ text }) => text === 'Never told.')).toBe(false);
    expect(asked.at(-1)).toBe('right-refitted');
  });

  it('has what a program drew judged by its program again, under the name its page has now', async () => {
    const fit = { pages: { p5: null } };
    const bad = { p2: { verdict: 'unreadable', why: 'A tangle.' } };
    const { ask, asked, requests } = scripted(fit, (ids, step) =>
      step.startsWith('right-sketch-') ? bad : allGood(ids),
    );
    const sketched = { p7: { program: 'function draw() {}', picture: 1 } };
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, { ...STAGED, sketched });
    expect(requests.get('right-sketch-fitted')).toContain('THE PROGRAM\nfunction draw() {}');
    expect(requests.get('right-fitted')).toContain('One verdict for each of: p1, p2, p4, p5, p7, p8, p9.');
    // It was the seventh paragraph, and is the sixth since one page went. What stands before it stays in its place.
    expect(asked).toContain('refit');
    expect(verdicts).not.toHaveProperty('p6');
    expect(now.story.paragraphs[5]?.see).toBe('the same');
  });

  it('shows no picture that is wrong to the end: the one before it stays', async () => {
    const wrong = { p7: { verdict: 'unreadable', why: 'A dark shape.' } };
    const { ask } = scripted({ pages: {} }, (ids) => ({ ...allGood(ids), ...wrong }));
    const { told: now, staging, verdicts } = await finishStory(ask, research, TOLD, STAGED);
    expect(now.story.paragraphs).toHaveLength(10);
    expect(now.story.paragraphs[6]?.see).toBe('the same');
    expect(beatsIn(staging)[6]).toEqual({ p: 'p7', shot: 'hold' });
    expect(verdicts).not.toHaveProperty('p7');
  });
});
