import { describe, expect, it } from 'vitest';
import { finishStory } from './finish-story.js';
import { allGood, filler, GOOD, MANY, research, scripted, STAGED, STORY, told, TOLD } from './finish-story.fixture.js';
import type { ToldStory } from './make-story.js';

const weak = { verdict: 'weak' as const, why: 'Beside the point.', do: '' };
const wrong = { verdict: 'false' as const, why: 'It is lit.', do: '' };
const withPages = (over: Readonly<Record<number, string>>): ToldStory => ({
  ...TOLD,
  story: {
    ...STORY,
    paragraphs: STORY.paragraphs.map((each, at) => (over[at] === undefined ? each : told(at, over[at]))),
  },
});
const textsOf = ({ story }: ToldStory): string[] => story.paragraphs.map((each) => ('text' in each ? each.text : ''));

describe('a doubt about words that nobody changed', () => {
  it('stays when a later check lets them pass', async () => {
    const { ask, asked } = scripted({ pages: {} }, allGood);
    const story = { ...STORY, title: 'They were afraid of the lamp' };
    const milder: typeof ask = (step, request) =>
      ask(step, step.includes('refitted') ? { ...request, user: request.user.replaceAll('afraid', 'there') } : request);
    const { told: now, verdicts } = await finishStory(milder, research, { ...TOLD, story }, STAGED, MANY);
    expect(asked).toContain('facts-refitted');
    expect(now.story.title).toBe(story.title);
    expect(verdicts['p1']).toMatchObject({ verdict: 'false', why: expect.stringContaining('were afraid') as string });
  });
});

describe('a page that gets its old words back in the last hand', () => {
  it('brings back the page that went, when only that one named somebody, and what is wrong further on is still found', async () => {
    const named = `${filler(4)} Henry Winstanley came.`;
    const given = withPages({ 4: named, 7: `${filler(7)} They were afraid.` });
    // The fifth page goes and gives its name to the sixth, whose new sentence no passage proves.
    const fit = { pages: { p5: null, p6: { text: 'Winstanley came. They were afraid.', cites: ['e1'] } } };
    const { ask } = scripted(fit, allGood);
    const { told: now, verdicts } = await finishStory(ask, research, given, STAGED, MANY);
    expect(textsOf(now)).toEqual(textsOf(withPages({ 4: named })));
    expect(Object.values(verdicts)).toEqual(Array.from({ length: 9 }, GOOD));
  });

  it('has them back when the new ones make a weak picture a false one', async () => {
    const fit = { pages: { p2: { text: 'The lamp was dark.', cites: ['e1'] } } };
    const { ask } = scripted(fit, (ids) => ({ ...allGood(ids), p2: wrong }));
    const before = { ...STAGED, verdicts: { ...STAGED.verdicts, p2: weak, p5: GOOD() } };
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, before, MANY);
    expect(textsOf(now)).toEqual(textsOf(TOLD));
    expect(verdicts['p2']).toEqual(weak);
  });

  it('does not get them back because the readers were harder on other pages this time', async () => {
    const text = 'The lamp was dark.';
    const { ask } = scripted({ pages: { p5: { text, cites: ['e1'] } } }, (ids) => ({
      ...allGood(ids),
      p2: weak,
      p3: weak,
    }));
    const before = { ...STAGED, verdicts: { ...STAGED.verdicts, p5: weak } };
    const { told: now, verdicts } = await finishStory(ask, research, TOLD, before, MANY);
    expect(textsOf(now)[4]).toBe(text);
    expect(verdicts).toMatchObject({ p2: weak, p3: weak, p5: GOOD() });
  });

  it('keeps what the reading after a cut found, when the cut comes to nothing', async () => {
    const { ask, asked } = scripted({ pages: {} }, allGood);
    const story = { ...withPages({ 6: 'They were afraid.' }).story, title: 'The cold lamp' };
    // Only when a page went does the check stumble over the title.
    const later: typeof ask = (step, request) =>
      ask(step, step === 'facts-fitted-cut' ? { ...request, user: request.user.replace('cold', 'afraid') } : request);
    const { told: now, verdicts } = await finishStory(later, research, { ...TOLD, story }, STAGED, () =>
      asked.includes('right-fitted') ? 5 : MANY(),
    );
    expect(asked).toContain('facts-fitted-cut');
    expect(now.story.title).toBe('The cold lamp');
    expect(verdicts['p1']).toMatchObject({ verdict: 'false', why: expect.stringContaining('were afraid') as string });
  });

  /** The third page goes and gives its name to the fifth, which also takes the ships of the sixth. */
  const given = withPages({ 2: `${filler(2)} Henry Winstanley came.`, 5: `${filler(5)} Both ships went down.` });
  const fit = {
    pages: {
      p3: null,
      p5: { text: `Winstanley saw the ships. ${filler(4)}`, cites: ['e1'] },
      p6: { text: 'The lamp was dark.', cites: ['e1'] },
    },
  };
  const staged = (third: typeof weak | typeof wrong) => ({
    ...STAGED,
    verdicts: { ...STAGED.verdicts, p3: third, p5: GOOD(), p8: weak },
  });

  it('brings back all that was moved to it, and each page keeps the verdict of the words it has', async () => {
    // By the new numbers the fourth page is the fifth of before, and the seventh the eighth.
    const { ask } = scripted(fit, (ids, step) => ({
      ...allGood(ids),
      ...(step === 'right-fitted' ? { p4: wrong, p7: weak } : {}),
    }));
    const { told: now, verdicts } = await finishStory(ask, research, given, staged(weak), MANY);
    expect(textsOf(now)).toEqual(textsOf(given));
    expect(Object.entries(verdicts).filter(([, { verdict }]) => verdict !== 'good')).toEqual([
      ['p3', weak],
      ['p8', weak],
    ]);
  });

  it('stays as it is told now when the pages that would come back are worse', async () => {
    const { ask } = scripted(fit, (ids, step) => ({
      ...allGood(ids),
      ...(step === 'right-fitted' ? { p4: weak } : {}),
    }));
    const { told: now, verdicts } = await finishStory(ask, research, given, staged(wrong), MANY);
    expect(textsOf(now)).toHaveLength(8);
    expect(textsOf(now)[3]).toContain('Winstanley saw the ships.');
    expect(verdicts['p4']).toEqual(weak);
  });

  it('leaves what a check found in the old words on their page, when the round itself comes to nothing', async () => {
    const [named, afraid] = [`${filler(4)} Henry Winstanley came.`, 'They were afraid.'];
    const doubted = withPages({ 4: named, 6: afraid, 7: afraid, 8: afraid });
    // The fifth page comes back here too. Without the last three the story would be too short, so all of it stays as it was.
    const refit = { pages: { p5: null, p6: { text: 'Winstanley came. They were afraid.', cites: ['e1'] } } };
    const { ask, asked } = scripted({ pages: {} }, (ids) => ({ ...allGood(ids), p5: wrong, p6: wrong }), refit);
    // Only the second reading of the facts stumbles over these sentences.
    const later: typeof ask = (step, request) =>
      ask(
        step,
        step.startsWith('facts-fitted') ? { ...request, user: request.user.replaceAll('afraid', 'cold') } : request,
      );
    const left = () => (asked.includes('refit') ? 5 : MANY());
    const { told: now, verdicts } = await finishStory(later, research, doubted, STAGED, left);
    expect(textsOf(now)).toEqual(textsOf(doubted));
    const doubts = Object.entries(verdicts).flatMap(([id, { why }]) => (why.includes('afraid') ? [id] : []));
    expect(doubts).toEqual(['p7', 'p8', 'p9']);
  });
});

describe('a sentence of old words that a late check refuses', () => {
  const finished = async (over: Readonly<Record<number, string>>) => {
    const given = withPages(over);
    const { ask } = scripted({ pages: {} }, allGood);
    const { told: now, verdicts } = await finishStory(ask, research, given, STAGED, MANY);
    return { given: textsOf(given), texts: textsOf(now), third: verdicts['p3'] };
  };
  const doubted = { verdict: 'false', why: expect.stringContaining('were afraid') as string };

  it('stays with its doubt when only it says who is meant further on', async () => {
    const { given, texts, third } = await finished({
      2: `${filler(2)} Henry Winstanley and his men were afraid.`,
      5: `${filler(5)} Then Winstanley's men lit the lamp.`,
    });
    expect(texts).toEqual(given);
    expect(third).toMatchObject(doubted);
  });

  it('stays too when the one that leans on it says so', async () => {
    const { given, texts, third } = await finished({
      2: `${filler(2)} All were afraid. Henry Winstanley stood among them.`,
      5: `${filler(5)} Then Winstanley lit the lamp.`,
    });
    expect(texts).toEqual(given);
    expect(third).toMatchObject(doubted);
  });

  it('goes when the story says elsewhere who that is, or never names them again', async () => {
    const afraid = `${filler(2)} Henry Winstanley and his men were afraid.`;
    const elsewhere = await finished({ 2: afraid, 5: `${filler(5)} Then Henry Winstanley lit the lamp.` });
    expect(elsewhere).toMatchObject({ third: GOOD() });
    expect(elsewhere.texts[2]).toBe(filler(2));
    expect((await finished({ 2: afraid })).texts[2]).toBe(filler(2));
  });

  it('goes when it only begins with a capital before a month', async () => {
    const { texts } = await finished({
      2: `${filler(2)} In March they were afraid.`,
      5: `${filler(5)} In the end all slept in the house.`,
    });
    expect(texts[2]).toBe(filler(2));
  });
});
