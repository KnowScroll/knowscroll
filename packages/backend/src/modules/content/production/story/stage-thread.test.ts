import { describe, expect, it } from 'vitest';
import { threadThatCanBe, withThread } from './stage-thread.js';

const ROOM = { kind: 'scene', place: 'cliff', light: 'day', weather: 'clear' };
const CLIP = { is: 'paperclip', state: 'whole' };
const TRUCK = { is: 'truck', state: 'standing' };

describe('the thread of a story', () => {
  it('is put into the first and the last picture when they lack it', () => {
    const stages = [
      { ...ROOM, things: { truck: TRUCK }, beats: [{ p: 'p1', shot: 'close', main: 'truck', number: '14' }] },
      { ...ROOM, things: { clip: CLIP }, beats: [{ p: 'p2', shot: 'alone', main: 'clip' }] },
      {
        ...ROOM,
        things: { truck: TRUCK, clip: CLIP },
        beats: [
          { p: 'p3', shot: 'alone', main: 'truck' },
          { p: 'p4', shot: 'approach', main: 'truck', from: 'truck' },
        ],
      },
    ];
    expect(withThread(stages, 'clip')).toMatchObject([
      { things: { clip: CLIP }, beats: [{ shot: 'beside', main: 'truck', small: 'clip', number: '14' }] },
      stages[1],
      { beats: [{ shot: 'alone' }, { shot: 'wide', things: ['truck', 'truck', 'clip'] }] },
    ]);
  });

  it('is not put where it cannot be: a ship in a laboratory, a screen in 1800', () => {
    const lab = {
      ...ROOM,
      place: 'laboratory',
      things: { pen: { is: 'pen' } },
      beats: [{ p: 'p1', shot: 'alone', main: 'pen' }],
    };
    const ship = { ...ROOM, things: { ship: { is: 'boat' } }, beats: [{ p: 'p2', shot: 'alone', main: 'ship' }] };
    expect(withThread([lab, ship], 'ship')[0]).toMatchObject({ things: { pen: {} }, beats: [{ shot: 'alone' }] });
    const old = {
      ...ROOM,
      year: 1800,
      things: { hut: { is: 'hut' } },
      beats: [{ p: 'p1', shot: 'alone', main: 'hut' }],
    };
    const screen = { ...ROOM, things: { page: { is: 'screen' } }, beats: [{ p: 'p2', shot: 'alone', main: 'page' }] };
    expect(withThread([old, screen], 'page')[0]).toMatchObject({ beats: [{ shot: 'alone' }] });
  });

  it('is no dwarf in a row with people: the row becomes a wide view', () => {
    const row = {
      ...ROOM,
      things: { keeper: { is: 'person', look: 'sailor' }, horse: { is: 'horse' } },
      beats: [{ p: 'p2', shot: 'line-up', things: ['keeper', 'horse'] }],
    };
    const light = {
      ...ROOM,
      things: { light: { is: 'lighthouse' } },
      beats: [{ p: 'p1', shot: 'alone', main: 'light' }],
    };
    expect(withThread([light, row], 'light')[1]).toMatchObject({
      beats: [{ shot: 'wide', things: ['keeper', 'horse', 'light'] }],
    });
  });

  it('gets its name back from a thing that it was traded for', () => {
    const traded = {
      ...ROOM,
      things: { clip: TRUCK },
      beats: [{ p: 'p2', shot: 'alone', main: 'clip', now: { clip: 'driving' }, label: { on: 'clip', text: 'Yahk' } }],
    };
    const own = { ...ROOM, things: { clip: CLIP }, beats: [{ p: 'p1', shot: 'alone', main: 'clip' }] };
    expect(withThread([own, traded, own], 'clip')[1]).toMatchObject({
      things: { 'clip-here': TRUCK },
      beats: [{ main: 'clip-here', now: { 'clip-here': 'driving' }, label: { on: 'clip-here' } }],
    });
  });

  it('is another thing when the one that was named can never be yellow', () => {
    const cloth = { ...ROOM, things: { clip: TRUCK, lamp: CLIP }, beats: [{ p: 'p1', shot: 'alone', main: 'clip' }] };
    const other = { ...ROOM, things: { pin: CLIP }, beats: [{ p: 'p2', shot: 'alone', main: 'pin' }] };
    expect(threadThatCanBe([other, cloth, cloth], 'clip')).toBe('lamp');
    const own = { ...ROOM, things: { clip: CLIP }, beats: [{ p: 'p1', shot: 'alone', main: 'clip' }] };
    expect(threadThatCanBe([cloth, own], 'clip')).toBe('clip');
    // One that stands nowhere under its name: "the water column" of a story whose stages call it a lamp.
    expect(threadThatCanBe([cloth], 'moon')).toBe('lamp');
    const truck = { ...ROOM, things: { van: TRUCK }, beats: [{ p: 'p1', shot: 'alone', main: 'van' }] };
    expect(threadThatCanBe([truck], 'moon')).toBe('moon');
  });
  it('may be a place on a map', () => {
    const map = {
      kind: 'map',
      land: 'island',
      light: 'night',
      places: { rock: { name: 'Rock', where: 'middle', as: 'lighthouse' } },
      beats: [{ p: 'p1', show: ['rock'] }],
    };
    const lamp = { ...ROOM, things: { lamp: CLIP }, beats: [{ p: 'p2', shot: 'alone', main: 'lamp' }] };
    expect(threadThatCanBe([map, lamp], 'rock')).toBe('rock');
  });

  it('leaves alone what it cannot read, and a picture that is somebody\u2019s words', () => {
    const quote = { ...ROOM, things: { clip: CLIP }, beats: [{ p: 'p1', shot: 'quote' }] };
    expect(withThread([quote, { kind: 'odd' }], 'clip')).toMatchObject([quote, { kind: 'odd' }]);
    expect(withThread([quote], undefined)).toEqual([quote]);
  });
});
