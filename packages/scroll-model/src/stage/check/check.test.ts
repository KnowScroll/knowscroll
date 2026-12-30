import { describe, expect, it } from 'vitest';
import { MANCHESTER_PARAGRAPHS, MANCHESTER_STAGING, MANCHESTER_TITLE } from '../test-support/manchester.js';
import { checkStaging, frameFaults, type StagedParagraph } from './index.js';
import { numbersIn, saysNumber, saysWords } from './said.js';

const check = (staging: unknown, paragraphs: readonly StagedParagraph[]) =>
  checkStaging(staging, 'The lamp', paragraphs);
const TEXT: readonly StagedParagraph[] = [
  { id: 'p1', text: 'In 1900 three keepers kept a lamp on a rock.', quote: false },
  { id: 'p2', text: 'One night the lamp went out.', quote: false },
];
const lamp = {
  kind: 'scene',
  place: 'sea',
  light: 'night',
  things: { lamp: { is: 'lighthouse', state: 'lit' }, keeper: { is: 'person', look: 'keeper' } },
  beats: [
    { p: 'p1', shot: 'beside', main: 'lamp', small: 'keeper' },
    { p: 'p2', shot: 'alone', main: 'lamp', now: { lamp: 'dark' } },
  ],
};
const staging = (stage: object, thread = 'lamp') => ({
  language: 'stage-language.v1',
  thread,
  drawings: [],
  stages: [stage],
});
const beats = (...changed: readonly object[]) => ({
  ...lamp,
  beats: lamp.beats.map((beat, index) => ({ ...beat, ...changed[index] })),
});
/** The places of the faults, with their words, or none. */
const faults = (input: unknown, paragraphs = TEXT): readonly string[] => {
  const checked = check(input, paragraphs);
  return checked.ok ? [] : checked.faults.map((fault) => `${fault.at}: ${fault.problem}`);
};

describe('checking a staging', () => {
  it('lets the story of the mock through', () => {
    const checked = checkStaging(MANCHESTER_STAGING, MANCHESTER_TITLE, MANCHESTER_PARAGRAPHS);
    expect(checked.ok ? [] : checked.faults).toEqual([]);
  });

  it('lets a small right story through', () => {
    expect(faults(staging(lamp))).toEqual([]);
  });

  it.each([
    ['a thing that does not exist', beats({ small: 'dog' }), 'stages.0.beats.0.small', 'no thing "dog"'],
    [
      'a state the thing does not have',
      beats({}, { now: { lamp: 'broken' } }),
      'stages.0.beats.1.now.lamp',
      'no state "broken"',
    ],
    ['a number the paragraph does not say', beats({ number: '1901' }), 'stages.0.beats.0.number', 'does not say 1901'],
    [
      'a label that is an idea',
      beats({ label: { on: 'lamp', text: 'Hope' } }),
      'stages.0.beats.0.label.text',
      'a name or a date',
    ],
    [
      'a label on something out of the picture',
      beats({}, { label: { on: 'keeper', text: 'lamp' } }),
      'stages.0.beats.1.label.on',
      'not in this picture',
    ],
    [
      'a quotation where nobody speaks',
      beats({}, { shot: 'quote', main: undefined }),
      'stages.0.beats.1',
      'only a quotation',
    ],
    ['a mill in a bedroom', { ...lamp, place: 'bedroom' }, 'stages.0.things.lamp', 'cannot be in a room'],
  ])('refuses %s', (_, stage, at, problem) => {
    const clean = JSON.parse(JSON.stringify(stage)) as object;
    expect(faults(staging(clean)).some((fault) => fault.startsWith(at) && fault.includes(problem))).toBe(true);
  });

  it('has no place for a crowd in a line-up, where it would be a heap of dwarfs', () => {
    const things = { ...lamp.things, board: { is: 'crowd', look: 'gentlemen', count: 4 } };
    const row = (shot: string) => ({
      ...beats({ shot, main: undefined, small: undefined, things: ['lamp', 'board'] }),
      things,
    });
    const of = (shot: string) => faults(JSON.parse(JSON.stringify(staging(row(shot)))));
    expect(of('line-up').join()).toContain('use the shot wide');
    expect(of('wide')).toEqual([]);
  });

  it('has no person in a line-up beside what is far larger than they are', () => {
    const of = (shot: string, is: string) => {
      const row = beats({ shot, main: undefined, small: undefined, things: ['lamp', 'large'] });
      const things = { ...lamp.things, lamp: { is: 'person', look: 'keeper' }, large: { is } };
      return faults(JSON.parse(JSON.stringify(staging({ ...row, things })))).join();
    };
    for (const is of ['lighthouse', 'wave', 'house']) {
      expect(of('line-up', is), is).toContain('would have the wrong size');
      expect(of('wide', is), is).not.toContain('would have the wrong size');
    }
    for (const is of ['door', 'horse', 'crate'])
      expect(of('line-up', is), is).not.toContain('would have the wrong size');
  });

  it("has no bed in a line-up with people, where it would be a doll's, and one in the wide view", () => {
    const room = (shot: string) => ({
      kind: 'scene',
      place: 'bedroom',
      light: 'night',
      things: { lamp: { is: 'lamp' }, keeper: { is: 'person' }, bed: { is: 'bed' } },
      beats: [
        { p: 'p1', shot, things: ['lamp', 'keeper', 'bed'] },
        { p: 'p2', shot: 'alone', main: 'lamp', now: { lamp: 'dark' } },
      ],
    });
    expect(faults(staging(room('line-up')))).toEqual([
      expect.stringMatching(/^stages\.0\.beats\.0\.things\.2: .*"bed" would have the wrong size/),
    ]);
    expect(faults(staging(room('wide')))).toEqual([]);
  });
  it('never shows a hand beside whole people: it is drawn as large as one', () => {
    const meeting = (people: object) => ({
      kind: 'scene',
      place: 'hall',
      light: 'day',
      things: { lamp: { is: 'lamp' }, hand: { is: 'hand' }, people },
      beats: [
        { p: 'p1', shot: 'meet', left: 'people', right: 'hand' },
        { p: 'p2', shot: 'alone', main: 'lamp' },
      ],
    });
    const desk = (small: object) => ({
      kind: 'scene',
      place: 'study',
      light: 'day',
      things: { lamp: { is: 'lamp' }, hand: { is: 'hand' }, small },
      beats: [
        { p: 'p1', shot: 'line-up', things: ['lamp', 'hand', 'small'] },
        { p: 'p2', shot: 'alone', main: 'lamp', now: { lamp: 'lit' } },
      ],
    });
    expect(faults(staging(desk({ is: 'person' })))).toEqual([
      expect.stringMatching(/^stages\.0\.beats\.0: a hand is drawn as large as a whole person/),
    ]);
    for (const is of ['board', 'crowd', 'rider'])
      expect(faults(JSON.parse(JSON.stringify(staging(meeting({ is }))))).join(), is).toContain(
        'a hand is drawn as large',
      );
    expect(faults(staging(meeting({ is: 'portrait' })))).toEqual([]);
    expect(faults(staging(desk({ is: 'coins' })))).toEqual([]);
  });
  it('has no rider and no board beside it either', () => {
    for (const is of ['rider', 'board']) {
      const row = beats({ shot: 'line-up', main: undefined, small: undefined, things: ['lamp', 'some'] });
      const things = { ...lamp.things, lamp: { is: 'lighthouse' }, some: { is } };
      expect(faults(JSON.parse(JSON.stringify(staging({ ...row, things })))).join(), is).toContain('"lamp" would have');
    }
  });

  it('sends a boat only to water that there was in that year', () => {
    const boat = (year?: number) =>
      faults(
        JSON.parse(
          JSON.stringify(staging({ ...lamp, place: 'road', year, things: { ...lamp.things, lamp: { is: 'boat' } } })),
        ),
      ).join();
    expect(boat(1800)).toContain('use the place harbour or sea or river');
    expect(boat(-55)).toContain('use the place sea or river');
  });

  it('wants every paragraph once and in order', () => {
    const turned = { ...lamp, beats: [...lamp.beats].reverse() };
    expect(faults(staging(turned)).join()).toContain('must follow the paragraphs');
    expect(faults(staging({ ...lamp, beats: lamp.beats.slice(0, 1) })).join()).toContain('no picture: p2');
  });

  it('wants the thread yellow wherever it stands', () => {
    expect(faults(staging(lamp, 'keeper')).join()).toContain('has nothing yellow on it');
  });

  it('wants the thread in one of the pictures', () => {
    expect(faults(staging(lamp, 'nowhere')).join()).toContain('no picture shows "nowhere"');
  });

  it('knows whether the first and the last picture show the thread, and refuses no story for it', () => {
    const missing = (first: object, last: object): readonly string[] => {
      const read = check(JSON.parse(JSON.stringify(staging(beats(first, last)))), TEXT);
      if (!read.ok) throw new Error('refused');
      return frameFaults(read.staging).map(({ problem }) => problem.slice(0, 18));
    };
    const keeper = { shot: 'alone', main: 'keeper', small: undefined };
    expect(missing({}, {})).toEqual([]);
    expect(missing({}, keeper)).toEqual(['the last picture d']);
    expect(missing(keeper, {})).toEqual(['the first picture ']);
  });

  it('lets nothing stand in a year in which it was not there, and says what was', () => {
    const inYear = (year: number, stage: object = {}) => check(staging({ ...lamp, year, ...stage }), TEXT);
    expect(inYear(1900).ok).toBe(true);
    expect(inYear(1200)).toMatchObject({
      faults: [
        { at: 'stages.0.things.lamp', choices: [] },
        { at: 'stages.0.things.keeper', choices: expect.arrayContaining(['knight', 'robed']) as unknown },
      ],
    });
    // Without a look it is drawn in its first one, which has a time too.
    const plain = { lamp: { is: 'lighthouse' }, keeper: { is: 'person' } };
    expect(inYear(2020, { things: plain })).toMatchObject({ faults: [{ at: 'stages.0.things.keeper' }] });
    expect(inYear(1700, { place: 'mill-town' })).toMatchObject({
      faults: expect.arrayContaining([expect.objectContaining({ at: 'stages.0.place' })]) as unknown,
    });
  });
  it('refuses a picture that does not change', () => {
    const paragraphs = [...TEXT, { id: 'p3', text: 'It stayed out.', quote: false }];
    const again = { ...lamp, beats: [...lamp.beats, { ...lamp.beats[1], p: 'p3' }] };
    expect(faults(staging(again), paragraphs).join()).toContain('same as the one before');
  });
  it('lets a map stay for two more paragraphs, and no longer', () => {
    const map = (count: number) => ({
      kind: 'map',
      land: 'island',
      light: 'night',
      places: { lamp: { name: 'rock', where: 'middle', as: 'lighthouse' } },
      beats: Array.from({ length: count }, (_, index) => ({ p: `p${index + 1}`, show: ['lamp'] })),
    });
    const text = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, text: 'The rock.', quote: false }));
    expect(faults(staging(map(3)), text(3))).toEqual([]);
    expect(faults(staging(map(4)), text(4)).join()).toContain('stays still for more than 2');
  });

  it('says where a wrong shape is', () => {
    expect(faults(staging({ ...lamp, light: 'noon' })).join()).toContain('stages.0.light');
  });

  it('still says what is wrong with the other stages when one has a wrong shape', () => {
    const wrong = { ...staging(lamp), stages: [{ ...lamp, light: 'noon' }, beats({ small: 'dog' })] };
    const found = faults(wrong).join();
    expect(found).toContain('stages.0.light');
    expect(found).toContain('stages.1.beats.0.small: ');
  });
});

describe('what a text says', () => {
  it('finds numbers in digits and in words', () => {
    expect([...numbersIn('By 1815 there were 1,819, and twenty-one a day.')]).toEqual(
      expect.arrayContaining(['1815', '1819', '21']),
    );
    expect(saysNumber('In 1801, 17% of people', '17%')).toBe(true);
    const spelled =
      'Eighty-one days, a million squares, two hundred and five men, 1.5 million bricks, twelve thousand six hundred.';
    expect([...numbersIn(spelled)].toSorted()).toEqual(['1000000', '12600', '1500000', '205', '81']);
    expect(saysNumber('In 1801, 17% of people', '7')).toBe(false);
  });
  it('finds names whatever their accents and marks', () => {
    expect(saysWords('Arthur Heywood’s Bank in Málaga', 'Heywoods Malaga')).toBe(true);
    expect(saysWords('Within twelve miles of it', '12 miles')).toBe(true);
    expect(saysWords('The lamp went out', 'despair')).toBe(false);
  });
});
