import { checkStaging } from '@knowscroll/scroll-model/admission';
import { STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import type { EvidencePassage } from '../evidence.js';
import { factFaults, readFacts, sentencesOf, withoutWrong } from './fact-check.js';
import type { Page } from './pages.js';
import { EXAMPLE_PAGES, EXAMPLE_SKETCHES, EXAMPLE_STAGING } from './stage-examples.js';
import { askForPictures, layPictures, readPictures, type StageWriterInput } from './stage-writer.js';
import { tidyStage, withPlainIds } from './stage-tidy.js';
import { readStory } from './story-plan.js';
import { layWords, readWords, type StoryWriterInput } from './story-writer.js';
import { wordFaults } from './word-faults.js';
import { copiedFrom, wrongFigures } from './words-check.js';

const passage = (handle: string, text: string): EvidencePassage => ({
  handle,
  text,
  claimId: `claim-${handle}`,
  pageId: 'page-1',
});
const passages = [
  passage('e1', 'The lamp of the lighthouse was reported dark on 15 December 1900 by a passing steamer.'),
  passage('e2', 'The relief keeper said: "The clock was stopped, the beds were empty and the gate was shut."'),
  passage('e3', 'That day, he said, was the longest of his life. He called and nobody came.'),
];
const page = (id: string, text: string): Page => ({ id, text, see: text, quote: false });
const problems = (result: {
  readonly ok: boolean;
  readonly faults?: readonly { readonly problem: string }[];
}): string => (result.faults ?? []).map((fault) => fault.problem).join(' | ');

describe('the examples the model is shown', () => {
  it('pass the check that the model has to pass', () => {
    const checked = checkStaging(
      { language: STAGE_LANGUAGE_VERSION, drawings: [], ...EXAMPLE_STAGING },
      'The money left by coach',
      EXAMPLE_PAGES,
    );
    expect(checked.ok ? [] : checked.faults).toEqual([]);
  });

  it('hold sketches that a stage writer may ask for', () => {
    const sketches = EXAMPLE_SKETCHES.map(({ sketch }) => sketch);
    const input: StageWriterInput = {
      title: 'How it works',
      pages: sketches.flatMap(({ beats }) => beats.map(({ p }) => page(p, 'Something moves.'))),
      thread: { object: '', opens: '', closes: '' },
    };
    const read = readPictures(
      JSON.stringify({ thread: 'air', stages: sketches.map((each) => ({ ...each, thread: true })) }),
      input,
    );
    expect(problems(read)).toBe('');
  });
});

describe('the story step', () => {
  const input = { brief: 'Three keepers', passages };
  it('says so when the research holds no story', () => {
    expect(readStory('{"noStory": "Nobody is named."}', input)).toEqual({
      ok: true,
      value: { kind: 'none', why: 'Nobody is named.' },
    });
  });
  const planned = (cite: string, inside: unknown = null): string => {
    const beat = { link: 'but', what: 'The lamp went dark', see: 'a dark lamp', cites: [cite] };
    return JSON.stringify({
      follow: 'the keepers',
      wants: 'to keep the light',
      stake: 'three lives',
      beats: [{ ...beat, link: 'open' }, beat, beat, beat, beat],
      inside,
      thread: { object: 'the lamp', opens: 'dark', closes: 'lit', cites: ['e1'] },
      lastLine: 'The lamp was lit again.',
    });
  };
  it('refuses a passage that does not exist', () => {
    expect(problems(readStory(planned('e9'), input))).toContain('no passage e9');
  });
  it('shows how it works when the subject asks for that', () => {
    expect(problems(readStory(planned('e1'), input))).toBe('');
    const asked = { ...input, brief: 'Three keepers. Show how the lamp turns.' };
    expect(problems(readStory(planned('e1'), asked))).toContain('the subject asks to show how it works');
    const step = { text: 'the lamp turns', cites: ['e1'] };
    // Wrapped in a list, or as the bare steps: it is the same answer.
    for (const inside of [{ beat: 2, steps: [step, step] }, [{ beat: 2, steps: [step, step] }], [step, step]])
      expect(problems(readStory(planned('e1', inside), asked))).toBe('');
  });
  it('is told once that its beats play inside a thing', () => {
    const under = planned('e1').replaceAll('a dark lamp', 'a cutaway of the rock under the lamp');
    expect(problems(readStory(under, input))).toContain(
      '5 of them (1, 2, 3, 4, 5, counted from 1) play inside a thing',
    );
    expect(readStory(under, input, 'let-pass')).toMatchObject({ ok: true });
  });
  it('finds the end of a plan in `inside`, where a model forgot to close that part', () => {
    const { thread, lastLine, ...rest } = JSON.parse(planned('e1')) as Record<string, unknown>;
    const step = { text: 'the lamp turns', cites: ['e1'] };
    const inside = { beat: 2, steps: [step, step], thread, lastLine, quote: null };
    for (const swallowing of [inside, [inside]])
      expect(readStory(JSON.stringify({ ...rest, inside: swallowing }), input)).toMatchObject({
        ok: true,
        value: { plan: { thread: { object: 'the lamp' }, lastLine: 'The lamp was lit again.', inside: { beat: 2 } } },
      });
  });
});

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
  it('refuses a title that asks', () => {
    expect(problems(read(good, { title: 'Why the lamp went dark' }))).toContain('a title is a thing');
  });
});

describe('the pictures step', () => {
  const input: StageWriterInput = {
    title: 'The dark lamp',
    pages: [page('p1', 'The lamp stood on a rock.'), page('p2', 'One night it went dark.')],
    thread: { object: 'the lamp', opens: 'It burns.', closes: 'It is dark.' },
  };
  const scene = {
    kind: 'scene',
    place: 'sea',
    light: 'night',
    things: { lamp: { is: 'lighthouse', state: 'lit' } },
    beats: [
      { p: 'p1', shot: 'alone', main: 'lamp' },
      { p: 'p2', shot: 'alone', main: 'lamp', now: { lamp: 'dark' } },
    ],
  };
  const reply = (stage: object, more: object = {}) => JSON.stringify({ thread: 'lamp', stages: [stage], ...more });

  it('reads an answer that a model wrapped in words', () => {
    expect(readPictures(`Here it is:\n\`\`\`json\n${reply(scene)}\n\`\`\``, input)).toMatchObject({ ok: true });
  });
  it('mends one stage and leaves the rest', () => {
    const wrong = reply({ ...scene, place: 'moon-base' });
    expect(problems(readPictures(wrong, input))).toContain('not in the list');
    for (const mend of [scene, { place: scene.place }])
      expect(readPictures(layPictures(wrong, JSON.stringify({ stages: { 0: mend } })), input)).toMatchObject({
        ok: true,
      });
  });
  it('puts one thing right that was sent alone, and keeps the others', () => {
    const things = { lamp: { is: 'lighthouse-of-stone', state: 'lit' }, boat: { is: 'boat' } };
    const beats = [{ p: 'p1', shot: 'beside', main: 'lamp', small: 'boat' }, scene.beats[1]];
    const wrong = reply({ ...scene, things, beats });
    expect(readPictures(wrong, input).ok).toBe(false);
    const mend = JSON.stringify({ stages: { 0: { things: { lamp: { is: 'lighthouse', state: 'lit' } } } } });
    expect(problems(readPictures(layPictures(wrong, mend), input))).toBe('');
  });
  it('is told once that the story does not end on its yellow thing', () => {
    const row = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((id) => [id, { is: 'boat' }]));
    const last = { ...scene, things: row, beats: [{ p: 'p2', shot: 'line-up', things: Object.keys(row) }] };
    const answer = JSON.stringify({ thread: 'lamp', stages: [{ ...scene, beats: [scene.beats[0]] }, last] });
    expect(problems(readPictures(answer, input))).toBe('the last picture does not show "lamp"; the story ends with it');
    expect(readPictures(answer, input, 'let-pass')).toMatchObject({ ok: true });
  });
  it('mends one field of a thing that is still to be drawn, and draws nothing smaller than can be seen', () => {
    const thorn = { words: 'a small thorn', height: 2 };
    const stage = { ...scene, things: { ...scene.things, thorn: { drawn: 'thorn' } } };
    const wrong = reply(stage, { make: { thorn } });
    expect(readPictures(wrong, input).ok).toBe(false);
    const mended = readPictures(layPictures(wrong, JSON.stringify({ make: { thorn: { rest: 'table' } } })), input);
    expect(mended).toMatchObject({ ok: true, value: { wanted: { thorn: { ...thorn, height: 6, rest: 'table' } } } });
  });
  it('says plainly that a thing is not in the library', () => {
    const wrong = reply({ ...scene, things: { lamp: { is: 'torch' } } });
    expect(problems(readPictures(wrong, input))).toBe('this name is not in the list you were given');
  });
  it('takes a thing that still has to be drawn', () => {
    const beats = [scene.beats[0], { p: 'p2', shot: 'close', main: 'lamp' }];
    const stage = { ...scene, things: { lamp: { drawn: 'oil-lamp' } }, beats };
    const make = { 'oil-lamp': { words: 'an oil lamp with a glass', height: 14, rest: 'table' } };
    const read = readPictures(reply(stage, { make }), input);
    expect(read).toMatchObject({ ok: true, value: { wanted: make } });
  });
  it('puts a mended stage where its paragraphs are, whatever number it was sent under', () => {
    const stage = (light: string, ...ps: string[]) => ({ kind: 'scene', light, beats: ps.map((p) => ({ p })) });
    const before = JSON.stringify({ stages: [stage('day', 'p1'), stage('day', 'p2', 'p3'), stage('day', 'p4')] });
    const lay = (stages: object) =>
      (JSON.parse(layPictures(before, JSON.stringify({ stages }))) as { stages: { light: string }[] }).stages.map(
        ({ light }) => light,
      );
    expect(lay({ 1: stage('night', 'p4') })).toEqual(['day', 'day', 'night']);
    expect(lay({ 1: stage('night', 'p2') })).toEqual(['day', 'night', 'day']);
    expect(lay({ 0: { light: 'dusk' } })).toEqual(['dusk', 'day', 'day']);
  });
  it('wants a year for every scene of a story with a date, and nothing of another century in it', () => {
    const dated = { ...input, pages: [page('p1', 'In 1846 he drew a watch.')] };
    const faultsOf = (stage: object, more: object = {}): string => {
      const scene = {
        kind: 'scene',
        place: 'old-office',
        light: 'day',
        things: { watch: { is: 'clock', look: 'pocket-watch' } },
        beats: [{ p: 'p1', shot: 'alone', main: 'watch' }],
      };
      const read = readPictures(JSON.stringify({ thread: 'watch', stages: [{ ...scene, ...stage }], ...more }), dated);
      return read.ok ? read.value.staging.colour : read.faults.map(({ problem }) => problem).join(' ');
    };
    expect(faultsOf({ year: 1846 })).toBe('yellow');
    expect(faultsOf({ year: 'about 1846' }, { colour: 'red' })).toBe('red');
    expect(faultsOf({})).toContain('in which "year"');
    expect(faultsOf({ year: 1846, place: 'office' })).toContain('"office" is of after 1950');
  });
  it('is told every thing, every place and both examples', () => {
    const { system } = askForPictures(input);
    for (const word of [
      '- lighthouse:',
      'underwater: floating',
      'office: indoors; office towers; after 1950',
      'knight (1000 to 1600)',
      'HEYWOOD',
      'bicycle pump',
      'SKETCHES:',
    ])
      expect(system).toContain(word);
    // A role holds this much (`reasoning`), and a rule that is cut off is lost.
    expect(system.length).toBeLessThan(32_768);
  });
});

describe('the fact check', () => {
  const story = {
    title: 'The dark lamp',
    dek: 'A steamer passed a rock.',
    questions: ['Who came to the rock first?'],
    paragraphs: [
      { text: 'The lamp was dark. The keepers were afraid.', strong: [], cites: ['e1'], see: 'A dark lamp.' },
      { quote: 'The clock was stopped', by: 'the relief keeper', cites: ['e2'], see: 'A clock on a wall.' },
    ],
  };
  const input = { story, passages };
  const said = (n: number, proof: string) => ({ n, verdict: 'said', proof });
  const reply = (third: object, fourth: object) =>
    JSON.stringify({
      sentences: [
        said(1, 'was reported dark'),
        said(2, 'by a passing steamer'),
        third,
        fourth,
        said(5, 'clock was stopped, the beds'),
      ],
    });
  const afraid = { n: 4, verdict: 'not-said', words: 'were afraid', problem: 'No passage tells what they felt.' };

  it('names the paragraph that says more than its passages', () => {
    const result = readFacts(reply(said(3, 'was reported dark'), afraid), input);
    expect(result).toMatchObject({ ok: true, value: [{ words: 'were afraid', sentence: { at: 0 } }] });
    if (!result.ok) return;
    expect(factFaults(result.value)[0]).toMatchObject({ at: 'paragraphs.0' });
    expect(withoutWrong(story, result.value, [])?.story.paragraphs[0]).toMatchObject({ text: 'The lamp was dark.' });
  });
  it('takes an unproven sentence out of the line under the title, and gives up when nothing is left of it', () => {
    const { questions, paragraphs, title } = story;
    const two = { title, questions, paragraphs, dek: 'A steamer passed a rock. Its crew was afraid.' };
    const unproven = (text: string) => [
      { sentence: { number: 3, at: 'dek' as const, text, cites: [] }, words: '', problem: '' },
    ];
    expect(sentencesOf(two).filter(({ at }) => at === 'dek')).toHaveLength(2);
    expect(withoutWrong(two, unproven('Its crew was afraid.'), [])?.story.dek).toBe('A steamer passed a rock.');
    expect(withoutWrong(story, unproven('A steamer passed a rock.'), [])).toBeNull();
  });
  it('takes a proof in pieces, and none that stands in no passage', () => {
    const result = readFacts(reply(said(3, 'the lamp had gone out'), said(4, 'The lamp … was reported dark')), input);
    expect(result.ok && result.value.map(({ sentence }) => sentence.number)).toEqual([3]);
  });
  it('takes a proof that was copied with one word changed, and none with another number', () => {
    const near = said(3, 'The lamp of this lighthouse was reported dark on 15 December 1900');
    const other = said(4, 'The lamp of the lighthouse was reported dark on 16 December 1900');
    const result = readFacts(reply(near, other), input);
    expect(result.ok && result.value.map(({ sentence }) => sentence.number)).toEqual([4]);
  });
  it('lets no line with a number pass as one that only carries the reader on', () => {
    const carried = (text: string) => {
      const sentences = [said(1, 'was reported dark'), said(2, 'by a passing steamer'), { n: 3, verdict: 'carries' }];
      const told = { ...story, paragraphs: [{ text, strong: [], cites: ['e1'], see: 'the same' }] };
      const result = readFacts(JSON.stringify({ sentences }), { story: told, passages });
      return result.ok && result.value.length;
    };
    expect(carried('Then they looked.')).toBe(0);
    expect(carried('Three men were gone.')).toBe(1);
  });
  it('asks again when a sentence got no verdict', () => {
    expect(problems(readFacts('{"sentences": []}', input))).toContain('no verdict for 1, 2');
  });
});

describe('slips that can only mean one thing', () => {
  const text = {
    whole: 'The lamp stood on a rock.',
    paragraphs: new Map([['p1', 'The lamp stood on a rock for 81 days.']]),
  };
  it('writes ids small, and leaves names that are read as they are', () => {
    const stage = {
      things: { H4: { is: 'clock', sign: 'H4' } },
      beats: [{ p: 'p1', main: 'H4', now: { H4: 'stopped' } }],
    };
    expect(withPlainIds({ thread: 'H4', stages: [stage] })).toEqual({
      thread: 'h4',
      stages: [
        { things: { h4: { is: 'clock', sign: 'H4' } }, beats: [{ p: 'p1', main: 'h4', now: { h4: 'stopped' } }] },
      ],
    });
  });
  it('writes the thread as an id, also one that names nothing', () => {
    expect(withPlainIds({ thread: 'Water column', stages: [] })).toEqual({ thread: 'water-column', stages: [] });
  });
  it('takes from a thing that was drawn for the story what only a thing of the library has', () => {
    const things = { campus: { is: 'drawn', drawn: 'university' }, probes: { drawn: 'probe', count: 4 } };
    expect(tidyStage({ things, beats: [] }, text)).toMatchObject({
      things: { campus: { drawn: 'university' }, probes: { drawn: 'probe' } },
    });
  });
  it('keeps the thread when a repair answers that it stays', () => {
    const before = JSON.stringify({ thread: 'lamp', stages: [] });
    expect(JSON.parse(layPictures(before, '{"thread": true, "stages": {}}'))).toMatchObject({ thread: 'lamp' });
  });
  it.each([
    ['1', 'Accurate to one third of a second a day.'],
    ['23', 'On March 23, 1857, the first one was put in.'],
  ])('makes no big %s out of: %s', (number, words) => {
    const stage = { things: {}, beats: [{ p: 'p1', shot: 'hold', number }] };
    const text = { whole: '', paragraphs: new Map([['p1', words]]) };
    expect(tidyStage(stage, text)).not.toMatchObject({ beats: [{ number }] });
  });
  it('writes a number as its paragraph writes it', () => {
    const paragraphs = new Map([['p1', 'A prize of £20,000 waited.']]);
    const stage = { things: {}, beats: [{ p: 'p1', shot: 'hold', number: '20000' }] };
    expect(tidyStage(stage, { whole: '', paragraphs })).toMatchObject({ beats: [{ number: '£20,000' }] });
  });
  it('leaves out the unit of a number that would be too long for the picture', () => {
    const paragraphs = new Map([['p1', 'The grid had 1,000,000 pixels.']]);
    const stage = { things: {}, beats: [{ p: 'p1', shot: 'hold', number: '1000000 pixels' }] };
    expect(tidyStage(stage, { whole: '', paragraphs })).toMatchObject({ beats: [{ number: '1,000,000' }] });
  });
  it('leaves out a number, a label and a state that say nothing true', () => {
    const beat = { p: 'p1', shot: 'alone', main: 'lamp' };
    const strange = { number: '82', label: { on: 'lamp', text: 'despair' }, now: { lamp: 'sad' } };
    const stage = {
      things: { lamp: { is: 'lighthouse', state: 'burning' } },
      beats: [
        { ...beat, ...strange },
        { ...beat, number: '81', now: { lamp: 'dark' } },
      ],
    };
    expect(tidyStage(stage, text)).toEqual({
      kind: 'scene',
      things: { lamp: { is: 'lighthouse' } },
      beats: [beat, { ...beat, number: '81', now: { lamp: 'dark' } }],
    });
  });
  it('fills a wide view with what the stage holds, and leaves one that holds too much to the checker', () => {
    const scene = (count: number) => ({
      kind: 'scene',
      things: Object.fromEntries(Array.from({ length: count }, (_, index) => [`thing-${String(index)}`, {}])),
      beats: [{ p: 'p1', shot: 'wide' }],
    });
    expect(tidyStage(scene(3), text)).toMatchObject({ beats: [{ things: ['thing-0', 'thing-1', 'thing-2'] }] });
    expect(tidyStage(scene(6), text)).toEqual(scene(6));
  });
});
