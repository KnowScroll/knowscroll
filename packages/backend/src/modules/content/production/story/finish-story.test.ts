import { describe, expect, it } from 'vitest';
import { sentencesOf } from './fact-check.js';
import { finishStory } from './finish-story.js';
import {
  allGood,
  beatsIn,
  filler,
  GOOD,
  MANY,
  research,
  scripted,
  STAGED,
  STORY,
  told,
  TOLD,
  TWICE,
} from './finish-story.fixture.js';
import type { ToldStory } from './make-story.js';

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
    const weak = { verdict: 'weak', why: 'Beside the point.' };
    const said = (ids: readonly string[]) => ({ ...allGood(ids), p2: weak, p4: weak, p8: weak });
    const { ask } = scripted({ pages: {} }, said, undefined, undefined, { pages: { p2: null, p4: null } });
    const { verdicts } = await finishStory(ask, research, TOLD, TWICE, MANY);
    expect(Object.values(verdicts).filter(({ why }) => why.startsWith('It is the picture of'))).toEqual([]);
    expect(Object.keys(verdicts)).toHaveLength(7);
  });

  it('gives the page of a picture that comes twice to the one before it, when its few words have room there', async () => {
    const paragraphs = STORY.paragraphs.map((each, index) => (index === 6 ? told(6, 'Nobody came.') : each));
    const { ask } = scripted({ pages: {} }, allGood);
    const { told: now } = await finishStory(ask, research, { ...TOLD, story: { ...STORY, paragraphs } }, TWICE, MANY);
    expect(now.story.paragraphs).toHaveLength(8);
    expect(now.story.paragraphs[5]).toMatchObject({ text: `${filler(5)} Nobody came.` });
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
      (ids, step) => ({ ...allGood(ids), ...(step === 'right-fitted' ? { p4: weak, p6: weak, p8: weak } : {}) }),
      undefined,
      undefined,
      { pages: { p6: null, p7: { text: anew, cites: ['e1'] } } },
    );
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, STAGED, MANY);
    expect(requests.get('shorten')).toContain(
      'At least 1 of these pages go, the ones that the story needs least: p4, p6, p8.',
    );
    expect(asked).toContain('facts-shortened');
    // Its words are new, so its picture is compared with them once more, and nothing else is.
    expect(requests.get('right-shortened')).toContain('One verdict for each of: p6.');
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
