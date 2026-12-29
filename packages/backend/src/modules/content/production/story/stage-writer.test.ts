import { STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import { checkStaging } from '@knowscroll/scroll-model/admission';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_PAGES, EXAMPLE_SKETCHES, EXAMPLE_STAGING } from './stage-examples.js';
import { layPictures } from './lay-pictures.js';
import { askForPictures, readPictures, type StageWriterInput } from './stage-writer.js';
import { page, problems } from './passages.fixture.js';
import { tidyStage, withPlainIds } from './stage-tidy.js';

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
      sketches: 'of-things',
    };
    const read = readPictures(
      JSON.stringify({ thread: 'air', stages: sketches.map((each) => ({ ...each, thread: true })) }),
      input,
    );
    expect(problems(read)).toBe('');
  });
});

describe('the pictures step', () => {
  const input: StageWriterInput = {
    title: 'The dark lamp',
    pages: [page('p1', 'The lamp stood on a rock.'), page('p2', 'One night it went dark.')],
    thread: { object: 'the lamp', opens: 'It burns.', closes: 'It is dark.' },
    sketches: 'of-things',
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
  it('has no picture that only holds the one before', () => {
    const answer = reply({ ...scene, beats: [scene.beats[0], { p: 'p2', shot: 'hold' }] });
    expect(problems(readPictures(answer, input))).toContain('every page has a picture of its own');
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
    const anything = askForPictures({ ...input, sketches: 'of-anything' }).system;
    for (const word of [
      '- lighthouse (lit turns the beam). state: dark | lit; parts: lamp, door; thread; only outdoors; after 1600',
      '- gravestone: a rounded headstone with a cross on it (',
      '- dog. state:',
      'underwater: floating',
      'office: indoors; office towers; after 1950',
      'knight (1000 to 1600)',
      'HEYWOOD',
      'bicycle pump',
      'SKETCHES:',
    ])
      expect(system).toContain(word);
    // A role holds this much (`reasoning`), and a rule that is cut off is lost.
    for (const rules of [system, anything]) expect(rules.length).toBeLessThan(32_768);
    // Whoever draws people badly is not shown an example with two of them.
    expect(system).not.toContain('two men who push');
    expect(anything).toContain('two men who push');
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
