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
const told = (index: number, text = filler(index)) => ({ text, strong: [], cites: [], see: `Room ${String(index)}.` });
const STORY: WrittenStory = {
  title: 'The dark lamp',
  dek: 'A steamer passed a rock.',
  questions: ['Who came first?'],
  paragraphs: Array.from({ length: 9 }, (_, index) => told(index)),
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
/** Room for every question. */
const MANY = () => 150;
const NOTHING_WRONG = '{"times": [], "who": [], "claims": [], "wrong": []}';

/** The model answers from a script; every sentence is proven but the ones that hold the word "afraid". */
function scripted(
  fit: object,
  last: (ids: readonly string[], step: string) => object,
  refit: object = { pages: {} },
  mended: object = { paragraphs: {} },
  shorten: object = { pages: {} },
) {
  const asked: string[] = [];
  const requests = new Map<string, string>();
  const ask: Ask = (asking, { user }) => {
    // Both readers of the pictures say the same here.
    const step = asking.replace(/-strict$/u, '');
    if (step === asking) asked.push(step);
    requests.set(step, user);
    if (step === 'fit') return Promise.resolve(JSON.stringify(fit));
    if (step === 'refit') return Promise.resolve(JSON.stringify(refit));
    if (step.startsWith('shorten')) return Promise.resolve(JSON.stringify(shorten));
    if (step.startsWith('expert-')) return Promise.resolve(NOTHING_WRONG);
    if (step.startsWith('mended')) return Promise.resolve(JSON.stringify(mended));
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
    const fit = { pages: { p5: null, p6: { text: 'The lamp was dark.', cites: ['e1'] } } };
    const { ask, asked, requests } = scripted(fit, allGood);
    const { told: now, staging, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(requests.get('fit')).toContain('Somebody who does not know the story sees: a lamp');
    expect(requests.get('fit')).toContain('wrong: false: It is lit.');
    expect(now.story.paragraphs.map(({ see }) => see)).toEqual([
      'Room 0.',
      'Room 1.',
      'Room 2.',
      'Room 3.',
      'Room 5.',
      'Room 6.',
      'Room 7.',
      'Room 8.',
    ]);
    const now8 = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    expect(beatsIn(staging).map(({ p }) => p)).toEqual(now8);
    expect(Object.keys(verdicts)).toEqual(now8);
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
        p6: { text: 'They were afraid.', cites: ['e1'] },
        p9: { text: 'The lamp was dark.', cites: ['e1'] },
      },
    };
    const { ask, asked } = scripted(fit, allGood);
    const { told: now, staging } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(asked).toContain('mended-fitted');
    expect(now.story.paragraphs[5]).toEqual(STORY.paragraphs[5]);
    expect(now.story.paragraphs[8]).toMatchObject({ text: 'The lamp was dark.' });
    expect(beatsIn(staging)).toHaveLength(9);
  });

  it('gives a page its old words back when its picture was right with them and is not with the new ones', async () => {
    const better = { text: 'The lamp was dark.', cites: ['e1'] };
    const fit = { pages: { p2: better, p5: null, p7: { text: 'The lamp was out.', cites: ['e1'] } } };
    const { ask } = scripted(fit, (ids) => ({ ...allGood(ids), p6: { verdict: 'weak', why: 'It burns.' } }));
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(now.story.paragraphs[1]).toMatchObject({ text: better.text });
    expect(now.story.paragraphs[5]).toEqual(STORY.paragraphs[6]);
    expect(Object.values(verdicts)).toEqual(Array.from({ length: 8 }, GOOD));
  });

  it('asks once more about the pages that still do not fit, and only about these', async () => {
    const wrong = { p4: { verdict: 'false', why: 'It burns.' } };
    const refit = {
      pages: { p4: { text: 'The lamp was dark.', cites: ['e1'] }, p6: { text: 'Never told.', cites: [] } },
    };
    const { ask, asked, requests } = scripted(
      { pages: {} },
      (ids, step) => ({ ...allGood(ids), ...(step === 'right-fitted' ? wrong : {}) }),
      refit,
    );
    const { told: now } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(requests.get('refit')).toContain('wrong: false: It burns.');
    expect(now.story.paragraphs[3]).toMatchObject({ text: 'The lamp was dark.' });
    expect(sentencesOf(now.story).some(({ text }) => text === 'Never told.')).toBe(false);
    expect(asked.at(-1)).toBe('right-refitted');
    expect(requests.get('right-refitted')).toContain('One verdict for each of: p4.');
  });

  it('has what a program drew judged by its program again, under the name its page has now', async () => {
    const fit = { pages: { p5: null } };
    const bad = { p2: { verdict: 'unreadable', why: 'A tangle.' } };
    const { ask, asked, requests } = scripted(fit, (ids, step) =>
      step.startsWith('right-sketch-') ? bad : allGood(ids),
    );
    const sketched = { p7: { sketch: 'p6', program: 'function draw() {}', picture: 1, shows: 'A lens turns.' } };
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, { ...STAGED, sketched }, MANY);
    expect(requests.get('right-sketch-fitted')).toContain('THE PROGRAM\nfunction draw() {}');
    expect(requests.get('right-fitted')).toContain('One verdict for each of: p1, p2, p3, p4, p5, p7, p8.');
    // It was the seventh paragraph, and is the sixth since one page went. What stands before it stays in its place.
    expect(asked).toContain('refit');
    expect(now.story.paragraphs.map(({ see }) => see)).not.toContain('Room 6.');
    expect(verdicts['p6']).toEqual(GOOD());
  });

  it('shows no picture that is wrong to the end: its words stand under the one before', async () => {
    const wrong = { p7: { verdict: 'unreadable', why: 'A dark shape.' } };
    const { ask } = scripted({ pages: {} }, (ids) => ({ ...allGood(ids), ...wrong }));
    const { told: now, staging, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(now.story.paragraphs).toHaveLength(8);
    expect(now.story.paragraphs[5]).toMatchObject({ text: `${filler(5)} ${filler(6)}`, see: 'Room 5.' });
    expect(beatsIn(staging).map(({ p }) => p)).toEqual(Object.keys(verdicts));
    expect(Object.values(verdicts)).toEqual(Array.from({ length: 8 }, GOOD));
  });

  it('keeps the page of a wrong picture when its words make a good one wrong', async () => {
    const wrong = { p7: { verdict: 'weak', why: 'A dark shape.' } };
    const paragraphs = STORY.paragraphs.map((each, index) => (index === 6 ? told(6, 'Nobody came.') : each));
    const { ask, asked } = scripted({ pages: {} }, (ids, step) =>
      step === 'right-joined'
        ? Object.fromEntries(ids.map((id) => [id, { verdict: 'false', why: 'It shows something else.' }]))
        : { ...allGood(ids), ...wrong },
    );
    const { told: now, verdicts } = await finishStory(
      ask,
      research,
      { ...TOLD, story: { ...STORY, paragraphs } },
      STAGED,
      MANY,
    );
    expect(asked).toContain('right-joined');
    expect(now.story.paragraphs).toHaveLength(9);
    expect(Object.values(verdicts).filter(({ verdict }) => verdict !== 'good')).toMatchObject([wrong.p7]);
  });

  it('calls a picture the same as another only as long as both are there', async () => {
    const [first, second] = STAGED.staging.stages;
    if (second?.kind !== 'scene') throw new Error('the second stage is a scene');
    const things = { ...second.things, p4: { is: 'person', look: LOOKS[3] } };
    const beats = second.beats.map((beat) => (beat.p === 'p7' ? { ...beat, right: 'p4' } : beat));
    const staging = { ...STAGED.staging, stages: [first, { ...second, things, beats }] } as unknown as Staging;
    const weak = { verdict: 'weak', why: 'Beside the point.' };
    const said = (ids: readonly string[]) => ({ ...allGood(ids), p2: weak, p4: weak, p8: weak });
    const { ask } = scripted({ pages: {} }, said, undefined, undefined, { pages: { p2: null, p4: null } });
    const { verdicts } = await finishStory(ask, research, TOLD, { ...STAGED, staging }, MANY);
    expect(Object.values(verdicts).filter(({ why }) => why.startsWith('It is the picture of'))).toEqual([]);
    expect(Object.keys(verdicts)).toHaveLength(7);
  });

  it('keeps no page for a picture that shows nothing new, when its few words have room before it', async () => {
    const paragraphs = STORY.paragraphs.map((each, index) => (index === 3 ? told(3, 'Nobody came.') : each));
    const weak = { verdict: 'weak', why: 'It is the picture before.' };
    const { ask } = scripted({ pages: {} }, (ids) => ({ ...allGood(ids), p4: weak, p8: weak }));
    const { told: now, verdicts } = await finishStory(
      ask,
      research,
      { ...TOLD, story: { ...STORY, paragraphs } },
      STAGED,
      MANY,
    );
    expect(now.story.paragraphs).toHaveLength(8);
    expect(now.story.paragraphs[2]).toMatchObject({ text: `${filler(2)} Nobody came.` });
    // The other one has too many words of its own, so its picture stays, and so does what is said about it.
    expect(Object.entries(verdicts).flatMap(([id, { verdict }]) => (verdict === 'weak' ? [id] : []))).toEqual(['p7']);
  });

  it('gets shorter when too many pictures stay weak: the page that is needed least goes, and the next one is put right', async () => {
    const weak = { verdict: 'weak', why: 'Beside the point.' };
    const anew = `The lamp was dark. ${filler(6)}`;
    const { ask, asked, requests } = scripted(
      { pages: {} },
      (ids) => ({ ...allGood(ids), p4: weak, p6: weak, p8: weak }),
      undefined,
      undefined,
      { pages: { p6: null, p7: { text: anew, cites: ['e1'] } } },
    );
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(requests.get('shorten')).toContain('At least 1 of these pages go: p4, p6, p8.');
    expect(asked).toContain('facts-shortened');
    // Its picture was right, and still is with half a sentence more.
    expect(asked).not.toContain('right-shortened');
    const texts = now.story.paragraphs.map((each) => ('text' in each ? each.text : ''));
    expect(texts).toHaveLength(8);
    expect(texts).not.toContain(filler(5));
    expect(texts[5]).toBe(anew);
    expect(Object.entries(verdicts).flatMap(([id, { verdict }]) => (verdict === 'weak' ? [id] : []))).toEqual([
      'p4',
      'p7',
    ]);
  });

  /** The same story with a sentence on its third page that no check lets through. */
  const AFRAID: ToldStory = {
    ...TOLD,
    story: {
      ...STORY,
      paragraphs: STORY.paragraphs.map((each, index) =>
        index === 2 ? told(2, `${filler(2)} The keepers were afraid.`) : each,
      ),
    },
  };

  it('cuts a sentence that the last check refuses, also from a page that nobody has changed', async () => {
    const { ask } = scripted({ pages: { p9: { text: 'The lamp was dark.', cites: ['e1'] } } }, allGood);
    const { told: now, verdicts } = await finishStory(ask, research, AFRAID, STAGED, MANY);
    expect(now.story.paragraphs[2]).toMatchObject({ text: filler(2) });
    expect(now.story.paragraphs[8]).toMatchObject({ text: 'The lamp was dark.' });
    expect(Object.values(verdicts)).toEqual(Array.from({ length: 9 }, GOOD));
  });

  it('tells whoever reviews the story of a title that the last check refuses, because nobody can cut a title', async () => {
    const story = { ...STORY, title: 'The keepers were afraid' };
    const { ask } = scripted({ pages: {} }, allGood);
    const { told: now, verdicts } = await finishStory(ask, research, { ...TOLD, story }, STAGED, MANY);
    expect(now.story.title).toBe(story.title);
    expect(verdicts['p1']).toMatchObject({ verdict: 'false', why: expect.stringContaining('were afraid') as string });
    expect(verdicts['p2']).toEqual(GOOD());
  });

  it('takes a repair of the words, and lets nobody say anew what there is to see', async () => {
    const mended = { paragraphs: { 5: { ...told(5, 'The lamp was dark.'), cites: ['e1'], see: 'A dark room.' } } };
    const fit = { pages: { p6: { text: 'They were afraid.', cites: ['e1'] } } };
    const { ask, asked } = scripted(fit, allGood, { pages: {} }, mended);
    const { told: now } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(asked).toContain('facts-fitted-last');
    expect(now.story.paragraphs[5]).toMatchObject({ text: 'The lamp was dark.', see: 'Room 5.' });
  });

  it('gives back the story it was given when a check cannot be read', async () => {
    const { ask } = scripted({ pages: { p9: { text: 'The lamp was dark.', cites: ['e1'] } } }, () => ({}));
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(now.story).toEqual(TOLD.story);
    expect(verdicts).toEqual(STAGED.verdicts);
  });

  it('begins nothing that it may not finish, and gives the story back as it is', async () => {
    const { ask, asked } = scripted({ pages: {} }, allGood);
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, STAGED, () => 5);
    expect(asked).toEqual([]);
    expect(now.story).toEqual(TOLD.story);
    expect(verdicts).toEqual(STAGED.verdicts);
  });

  it('has the picture of a page that took in the words of another compared with all of them', async () => {
    const wrong = { p7: { verdict: 'unreadable', why: 'A dark shape.' } };
    const { ask, requests } = scripted({ pages: {} }, (ids, step) =>
      step === 'right-joined'
        ? { p6: { verdict: 'weak', why: 'Only the first half.' } }
        : { ...allGood(ids), ...wrong },
    );
    const { verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(requests.get('right-joined')).toContain('One verdict for each of: p6.');
    expect(verdicts['p6']).toMatchObject({ verdict: 'weak', why: 'Only the first half.' });
  });
});
