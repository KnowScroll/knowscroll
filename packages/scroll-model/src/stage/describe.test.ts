import { describe, expect, it } from 'vitest';
import { THINGS, type ThingEntry, type ThingName } from './catalogue/index.js';
import { LOOK_WORDS } from './catalogue/look-words.js';
import { STATE_WORDS, stateWords } from './catalogue/state-words.js';
import { describeStaging } from './describe.js';
import { Staging } from './language.js';

const FIGURES: readonly string[] = ['person', 'portrait'];
const staged = (things: object, beat: object): Staging =>
  Staging.parse({
    language: 'stage-language.v1',
    thread: 'one',
    drawings: [],
    stages: [{ kind: 'scene', place: 'study', light: 'day', things, beats: [{ p: 'p1', ...beat }] }],
  });

describe('a picture in words', () => {
  it('has words for every look of every thing, and for no other', () => {
    const looks = (Object.entries(THINGS) as [ThingName, ThingEntry][])
      .filter(([name, entry]) => entry.looks !== undefined && !FIGURES.includes(name))
      .map(([name, entry]) => [name, [...(entry.looks ?? [])].sort()]);
    expect(Object.fromEntries(looks)).toEqual(
      Object.fromEntries(Object.entries(LOOK_WORDS).map(([name, words]) => [name, Object.keys(words).sort()])),
    );
  });

  it('says which kind of clock it is, and who is looking at it', () => {
    const things = {
      one: { is: 'clock', look: 'pocket-watch' },
      two: { is: 'person', look: 'old-man', state: 'reading' },
    };
    expect(describeStaging(staged(things, { shot: 'meet', left: 'two', right: 'one' })).p1).toBe(
      'In a room full of books by day: an old man reading a book held in both hands faces a pocket watch.',
    );
  });

  it('says what is seen where the name of a state would not', () => {
    const things = { one: { is: 'table', state: 'laid' }, two: { is: 'person', look: 'man', state: 'carrying' } };
    expect(describeStaging(staged(things, { shot: 'meet', left: 'two', right: 'one' })).p1).toBe(
      'In a room full of books by day: a man bent under a big sack faces a table laid for a meal, with bread and a jug.',
    );
  });

  it('names a face by what a face shows, and no figure by a word that nobody says', () => {
    const said = (things: object) => describeStaging(staged(things, { shot: 'alone', main: 'one' })).p1;
    expect(said({ one: { is: 'portrait', look: 'traveller' } })).toContain('the face of a man in a broad hat');
    expect(said({ one: { is: 'person', look: 'robed' } })).toContain('a man in a long robe');
  });

  it('has its own words for every look where looks differ, and never the same words for two states', () => {
    for (const [name, states] of Object.entries(STATE_WORDS) as [ThingName, Record<string, unknown>][]) {
      const entry: ThingEntry = THINGS[name];
      for (const look of entry.looks ?? [undefined]) {
        const said = entry.states.map((state) => stateWords(name, state, look));
        expect(said, `${name} ${String(look)}`).not.toContain(undefined);
        expect(new Set(said).size, `${name} ${String(look)}`).toBe(entry.states.length);
      }
      expect(Object.keys(states).sort()).toEqual([...entry.states].sort());
    }
  });

  it('says where the places of a map lie', () => {
    const staging = Staging.parse({
      language: 'stage-language.v1',
      thread: 'home',
      drawings: [],
      stages: [
        {
          kind: 'map',
          land: 'open-sea',
          light: 'day',
          places: {
            home: { name: 'Portsmouth', where: 'north-east', as: 'port' },
            away: { name: 'Jamaica', where: 'south-west', as: 'port' },
          },
          beats: [{ p: 'p1', show: ['home', 'away'] }],
        },
      ],
    });
    expect(describeStaging(staging).p1).toBe(
      'A map of the sea with Portsmouth in the north east and Jamaica in the south west.',
    );
  });

  it('says whose name stands in it, and which number', () => {
    const things = { one: { is: 'person', look: 'king' }, two: { is: 'person', look: 'sailor' } };
    const beat = { shot: 'meet', left: 'one', right: 'two', label: { on: 'one', text: 'Harrison' }, number: '1819' };
    expect(describeStaging(staged(things, beat)).p1).toBe(
      'In a room full of books by day: a king faces a sailor. The name "Harrison" stands on a king. The number 1819 stands large in the picture.',
    );
  });

  it('counts a crowd', () => {
    const things = { one: { is: 'crowd', look: 'sailors', count: 12 } };
    expect(describeStaging(staged(things, { shot: 'alone', main: 'one' })).p1).toBe(
      'In a room full of books by day: a crowd of sailors, 12 of them.',
    );
  });
});
