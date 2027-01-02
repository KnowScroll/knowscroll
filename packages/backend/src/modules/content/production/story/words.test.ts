import { describe, expect, it } from 'vitest';
import { copiedFrom, wrongFigures } from './words-check.js';
import { joined, layWords, readWords, type StoryWriterInput } from './story-writer.js';
import { passages, problems } from './passages.fixture.js';
import { quotationFault } from './quotation.js';
import { wordFaults } from './word-faults.js';

describe('the words step', () => {
  const input: StoryWriterInput = {
    brief: 'Three keepers',
    passages,
    pages: [{ url: 'https://en.wikipedia.org/wiki/Flannan_Isles_Lighthouse' }],
    plan: {} as StoryWriterInput['plan'],
  };
  /** Sentences that share no more than their small words, so that none counts as said twice. */
  const LETTERS = 'bdfgklmnprst';
  const filler = (index: number) =>
    Array.from({ length: 32 }, (_, at) =>
      at % 3 === 0 ? 'the' : `${LETTERS[index % 12]}a${LETTERS[at % 12]}o${LETTERS[(index + at) % 12]}`,
    ).join(' ');
  const story = (first: object) => ({
    title: 'The dark lamp',
    dek: 'Three men kept a light on a rock.',
    questions: ['Who came to the rock first?'],
    paragraphs: [
      { see: 'A lamp on a rock in the sea.', ...first },
      ...Array.from({ length: 11 }, (_, index) => ({
        text: filler(index),
        strong: [],
        cites: [],
        see: `Keeper ${LETTERS[index] ?? ''} on the stairs.`,
      })),
    ],
  });
  /** Everything code finds in one answer: its shape first, then its words. */
  const read = (first: object, over: object = {}) => {
    const words = readWords(JSON.stringify({ ...story(first), ...over }));
    if (!words.ok) return words;
    const { truth, style } = wordFaults(words.value, input);
    return { ok: truth.length + style.length === 0, faults: [...truth, ...style] };
  };
  const good = {
    text: 'On 15 December 1900 a steamer passed the rock, and the lamp was dark. It was the first sign.',
    strong: [],
    cites: ['e1'],
    see: 'A steamer passes a dark lighthouse at night.',
  };

  it('lets a right text through', () => {
    expect(problems(read(good))).toBe('');
  });
  it.each([
    [
      'a figure no cited passage holds',
      { text: 'On 16 December the lamp was dark.', cites: ['e1'] },
      'do not write these figures',
    ],
    [
      'a copy',
      { text: 'The lamp of the lighthouse was reported dark on 15 December 1900 by a passing steamer.', cites: ['e1'] },
      'copied from a passage',
    ],
    [
      'a quotation that was never said',
      { quote: 'The clock was broken', by: 'the relief keeper', cites: ['e2'] },
      'not word for word',
    ],
    [
      'the words of the encyclopedia, given to a person',
      { quote: 'He called and nobody came.', by: 'the relief keeper', cites: ['e3'] },
      'the words of the passage, not of the relief keeper',
    ],
    [
      'a sentence about the speaker, given as their own words',
      { quote: 'That day, he said, was the longest of his life.', by: 'the relief keeper', cites: ['e3'] },
      'it is not what they said',
    ],
    [
      'a word about the telling',
      { text: 'Each one is a change you could draw.', cites: [] },
      'talks about the telling',
    ],
    [
      'a word about the sources',
      { text: 'Why they changed ships the sources do not say.', cites: [] },
      'talks about the telling',
    ],
    ['an order to the reader', { text: 'Now look again at those ships.', cites: [] }, 'talks about the telling'],
    ['another one', { text: 'Read the rule once more, slowly.', cites: [] }, 'talks about the telling'],
    ['the voice of school', { text: 'This shows how dangerous the work was.', cites: ['e1'] }, 'sounds like school'],
    ['a question to the reader', { text: 'Where did the three men go?', cites: ['e1'] }, 'no questions'],
  ])('refuses %s', (_, paragraph, problem) => {
    expect(problems(read(paragraph))).toContain(problem);
  });
  it('lets a real quotation through', () => {
    expect(
      read({ quote: 'The clock was stopped, the beds were empty', by: 'the relief keeper', cites: ['e2'] }),
    ).toMatchObject({ ok: true });
  });
  it('reads a text with a speaker as a quotation', () => {
    const said = { text: '“The clock was stopped, the beds were empty”', by: 'the relief keeper', cites: ['e2'] };
    expect(problems(read(said))).toBe('');
  });
  it('keeps bold words only when they stand in the text', () => {
    const words = readWords(JSON.stringify(story({ ...good, strong: ['a steamer passed', 'the moon', good.text] })));
    expect(words).toMatchObject({ ok: true, value: { paragraphs: { 0: { strong: ['a steamer passed'] } } } });
  });
  it('mends one paragraph and leaves the rest', () => {
    const before = JSON.stringify(story({ text: 'On 16 December the lamp was dark.', cites: ['e1'] }));
    const mended = readWords(layWords(before, JSON.stringify({ paragraphs: { 0: good } })));
    expect(mended).toMatchObject({ ok: true, value: { paragraphs: { 0: good, 1: { text: filler(0) } } } });
  });
  it('keeps what a repaired paragraph showed and rested on, when the repair says nothing of it', () => {
    const before = JSON.stringify(story(good));
    const text = 'The lamp was dark that night.';
    const mended = readWords(layWords(before, JSON.stringify({ paragraphs: { 0: { text, strong: [] } } })));
    expect(mended).toMatchObject({
      ok: true,
      value: { paragraphs: { 0: { text, cites: good.cites, see: good.see } } },
    });
  });
  it('knows a small number in either writing, and no copy in a long name', () => {
    expect(wrongFigures('It ticked five times a second.', ['It runs at 5 ticks per second.'])).toEqual([]);
    expect(wrongFigures('It ticked five times a second.', ['It runs at 5.5 ticks per second.'])).toEqual(['five']);
    const source = 'he went to the National High Tech Crime Unit of the Wiltshire Constabulary in May';
    expect(copiedFrom('So the National High Tech Crime Unit of the Wiltshire Constabulary came.', [source], 9)).toEqual(
      [],
    );
    expect(
      copiedFrom(
        'He said a loan that could take many years to repay.',
        ['a loan that could take many years to repay'],
        9,
      ),
    ).toHaveLength(1);
  });
  it('refuses a paragraph that says again what another said', () => {
    const twin = {
      text: 'The lamp was dark on 15 December 1900, and a steamer passed the rock.',
      strong: [],
      cites: ['e1'],
      see: 'A dark rock.',
    };
    const paragraphs = [good, twin, ...story(good).paragraphs.slice(1)];
    expect(problems(read(good, { paragraphs }))).toContain('says the same as paragraph 0');
  });
  it('hears a repeat sooner when it stands beside what it repeats', () => {
    const said = (text: string, see = text) => ({ text, strong: [], cites: [], see });
    const patched = said(
      'So Caesar pulls back across the Channel. He takes only the ships that can be patched with wreckage from the others.',
    );
    const again = said(
      'Only the ships that can be patched with wreckage go with him, and they cross back over the sea.',
    );
    const rest = story(good).paragraphs.slice(1);
    expect(problems(read(good, { paragraphs: [patched, again, ...rest] }))).toContain('says the same as paragraph 0');
    expect(problems(read(good, { paragraphs: [patched, ...rest, again] }))).not.toContain('says the same');
  });
  it('refuses a paragraph that lets us see what an earlier one showed', () => {
    const [first, second, ...rest] = story(good).paragraphs;
    const twice = { ...second, see: 'The steamer passes the dark lighthouse at night.' };
    expect(problems(read(good, { paragraphs: [first, twice, ...rest] }))).toContain('see the same as paragraph 0');
    const next = { ...second, see: 'Three men climb the stairs of the lighthouse.' };
    expect(problems(read(good, { paragraphs: [first, next, ...rest] }))).toBe('');
  });
  it('lets the story end on the thing it began with', () => {
    const { paragraphs } = story(good);
    const end = { ...paragraphs[11], see: good.see };
    expect(problems(read(good, { paragraphs: [...paragraphs.slice(0, 11), end] }))).toBe('');
  });
  it('puts a line that lets us see nothing new into the paragraph before it, when there is room', () => {
    const held = (text: string) => ({ text, strong: [], cites: ['e2'], see: 'The same.' });
    const rest = story(good).paragraphs.slice(1, 11);
    const words = readWords(JSON.stringify({ ...story(good), paragraphs: [good, held('Then nobody came.'), ...rest] }));
    expect(words).toMatchObject({
      ok: true,
      value: {
        paragraphs: {
          0: { text: `${good.text} Then nobody came.`, strong: [], cites: ['e1', 'e2'], see: good.see },
          1: { text: filler(0) },
        },
      },
    });
    const long = read(good, { paragraphs: [good, held(filler(11)), ...rest] });
    expect(problems(long)).toBe(
      'every paragraph has a picture of its own: tell something that we can see here and say it in "see", or put the one thing that counts into the paragraph before, and send all paragraphs again',
    );
    expect(problems(read({ ...good, see: 'the same' }))).toContain('a picture of its own');
    const quote = {
      quote: 'The clock was stopped, the beds were empty',
      by: 'the relief keeper',
      cites: ['e2'],
      see: 'A clock.',
    };
    expect(problems(read(good, { paragraphs: [good, quote, held('Then nobody came.'), ...rest.slice(1)] }))).toContain(
      'a picture of its own',
    );
  });
  it('asks for what there is to see in every paragraph', () => {
    expect(problems(read({ ...good, see: undefined }))).not.toBe('');
  });
  it('names the words that make a paragraph heavy, and leaves everyday words alone', () => {
    const heavy = 'The compartment became more acidic, activating degradative enzymes that decomposed the material.';
    expect(problems(read({ text: heavy, strong: [], cites: ['e1'] }))).toContain('encyclopedia (compartment,');
    const light = 'The pocket turned sour, and whatever was in it began to come apart.';
    expect(problems(read({ text: light, strong: [], cites: ['e1'] }))).not.toContain('encyclopedia');
  });
  it('counts the paragraphs that play inside a thing', () => {
    const under = (many: number) =>
      story(good).paragraphs.map((each, index) =>
        index < many ? { ...each, see: `Cell ${LETTERS[index] ?? ''} cut open.` } : each,
      );
    expect(problems(read(good, { paragraphs: under(5) }))).toContain('5 of them (0, 1, 2, 3, 4) play inside a thing');
    expect(problems(read(good, { paragraphs: under(4) }))).toBe('');
  });
  it('refuses more numbers than anybody remembers', () => {
    const listed = { text: `It was dark on ${'15 1900 '.repeat(9).trim()}.`, strong: [], cites: ['e1'] };
    expect(problems(read(listed))).toContain('18 numbers and dates');
  });
  it('lets a page tell of two days, and not of three', () => {
    const dated = (...days: string[]) =>
      problems(read({ ...good, text: `The lamp was dark on ${days.join(' and on ')}.` }));
    expect(dated('15 December', '26 December')).not.toContain('it tells of three days');
    expect(dated('15 December', '20 December', '26 December')).toContain('it tells of three days');
  });
  it('refuses a title that asks', () => {
    expect(problems(read(good, { title: 'Why the lamp went dark' }))).toContain('a title is a thing');
  });

  it('puts every text into the form the document takes, before anybody judges it', () => {
    const words = readWords(
      JSON.stringify({
        ...story({ ...good, text: ' On 15 December 1900 a steamer passed the rock,\nand the lamp was dark. ' }),
        questions: ['Who came to the rock first? '],
      }),
    );
    expect(words).toMatchObject({
      ok: true,
      value: {
        questions: ['Who came to the rock first?'],
        paragraphs: { 0: { text: 'On 15 December 1900 a steamer passed the rock, and the lamp was dark.' } },
      },
    });
  });
  it.each([
    ['a paragraph', { ...good, text: 'He bought milliondollarhomepage.com that night.' }, {}],
    ['the title', good, { title: 'The night of Amazon.com' }],
    ['a question', good, { questions: ['Who paid for amazon.com?'] }],
  ])('refuses a web address in %s, where a repair still can help', (_, first, over) => {
    const words = readWords(JSON.stringify({ ...story(first), ...over }));
    if (!words.ok) throw new Error(problems(words));
    expect(
      wordFaults(words.value, input)
        .truth.map(({ problem }) => problem)
        .join(),
    ).toContain('web address');
  });
  it('checks the figures of a question as well', () => {
    const asks = { questions: ['Why did 45 sailors leave in 1702?'] };
    expect(problems(read(good, asks))).toContain('do not write these figures so: 45, 1702');
  });
  it('joins no two paragraphs that rest on more passages than one may cite', () => {
    const cited = (from: number, count: number) => ({
      ...good,
      cites: Array.from({ length: count }, (_, index) => `e${String(from + index)}`),
    });
    expect(joined(cited(1, 6), cited(7, 2), 90)?.cites).toHaveLength(8);
    expect(joined(cited(1, 6), cited(7, 3), 90)).toBeNull();
  });
});

describe('a quotation', () => {
  const fault = (quote: string, ...texts: readonly string[]) => quotationFault({ quote, by: 'Tom' }, texts);
  const DENIED = 'Tom said: "I never said I killed him, and I did not. I was at home."';
  it('may be a part of what was said', () => {
    expect(fault('I was at home', DENIED)).toBeNull();
    expect(fault('I never said I killed him, and I did not.', DENIED)).toBeNull();
  });
  it('may not leave out the words that turn it round', () => {
    expect(fault('I killed him', DENIED)).toContain('leaves out words that change what was said');
    expect(fault('We will win', 'She wrote: “We will win if the rain stops.”')).toContain('leaves out words');
  });
  it('begins and ends with a whole word', () => {
    expect(fault('he end', 'He said: "This is the end."')).not.toBeNull();
  });
  it('is not what the page says itself, also when the passage begins in the middle of a quotation', () => {
    const letter = 'we saw the light go out," wrote Tom, and then the boat went down with all its men. "I swam."';
    expect(fault('We saw the light go out', letter)).toBeNull();
    expect(fault('I swam.', letter)).toBeNull();
    expect(fault('and then the boat went down with all its men', letter)).toContain('the words of the passage');
  });
});
