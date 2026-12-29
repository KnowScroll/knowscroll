import { describe, expect, it } from 'vitest';
import { withThread } from './stage-thread.js';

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

  it('leaves alone what it cannot read, and a picture that is somebody\u2019s words', () => {
    const quote = { ...ROOM, things: { clip: CLIP }, beats: [{ p: 'p1', shot: 'quote' }] };
    expect(withThread([quote, { kind: 'odd' }], 'clip')).toMatchObject([quote, { kind: 'odd' }]);
    expect(withThread([quote], undefined)).toEqual([quote]);
  });
});
