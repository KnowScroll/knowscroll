import type { PictureState } from '@knowscroll/scroll-model';
import {
  LIVE_ERROR_MAX,
  LIVE_NOW_MAX,
  glideOf,
  isFromFrame,
  liveStateAt,
  makeMessageLimiter,
  parseFrameMessage,
} from './live-protocol';

describe('what the page believes of a message from the frame', () => {
  it('takes the five messages a frame sends, in their fixed shapes', () => {
    expect(parseFrameMessage({ type: 'ks-hello', kitVersion: 'ink-sketch-r6.1' })).toEqual({
      type: 'ks-hello',
      kitVersion: 'ink-sketch-r6.1',
    });
    expect(parseFrameMessage({ type: 'ks-size', h: 301.4 })).toEqual({ type: 'ks-size', h: 301 });
    expect(parseFrameMessage({ type: 'ks-now', text: 'Ventricles relax' })).toEqual({
      type: 'ks-now',
      text: 'Ventricles relax',
    });
    expect(parseFrameMessage({ type: 'ks-now', text: '' })).toEqual({ type: 'ks-now', text: '' });
    expect(parseFrameMessage({ type: 'ks-ready' })).toEqual({ type: 'ks-ready' });
    expect(parseFrameMessage({ type: 'ks-error', message: 'x is not defined (program line 4)' })).toEqual({
      type: 'ks-error',
      message: 'x is not defined (program line 4)',
    });
  });

  it('drops everything else: other kinds, missing or extra keys, values of the wrong kind, numbers out of bounds', () => {
    const refused: unknown[] = [
      undefined,
      null,
      'ks-ready',
      42,
      [],
      {},
      { type: 'ks-state', state: {} },
      { type: 'ks-init', program: 'x' },
      { type: 'ks-ready', extra: 1 },
      { type: 'ks-hello' },
      { type: 'ks-hello', kitVersion: 'Round 6!' },
      { type: 'ks-hello', kitVersion: 6 },
      { type: 'ks-size' },
      { type: 'ks-size', h: '300' },
      { type: 'ks-size', h: Number.NaN },
      { type: 'ks-size', h: Infinity },
      { type: 'ks-size', h: 99 },
      { type: 'ks-size', h: 401 },
      { type: 'ks-size', h: 300, w: 1 },
      { type: 'ks-now', text: 7 },
      { type: 'ks-now', text: 'x'.repeat(LIVE_NOW_MAX + 1) },
      { type: 'ks-now', text: 'ok', html: '<b>' },
      { type: 'ks-error', message: 'x'.repeat(LIVE_ERROR_MAX + 1) },
      { type: 'ks-error' },
      { type: ['ks-ready'] },
      { type: 'constructor' },
      { type: '__proto__' },
    ];
    for (const message of refused) expect(parseFrameMessage(message)).toBeUndefined();
  });

  it('reads what postMessage delivers (a structured clone), and a clone that carries a prototype key is no message', () => {
    expect(parseFrameMessage(structuredClone({ type: 'ks-ready' }))).toEqual({ type: 'ks-ready' });
    expect(parseFrameMessage(structuredClone(JSON.parse('{"type":"ks-ready","__proto__":{"x":1}}')))).toBeUndefined();
  });

  it('believes only the frame this page made, from an opaque origin', () => {
    const frame = {};
    expect(isFromFrame({ source: frame, origin: 'null' }, frame)).toBe(true);
    expect(isFromFrame({ source: frame, origin: 'https://app.dev.knowscroll.space' }, frame)).toBe(false);
    expect(isFromFrame({ source: {}, origin: 'null' }, frame)).toBe(false);
    expect(isFromFrame({ source: null, origin: 'null' }, null)).toBe(false);
    expect(isFromFrame({ source: undefined, origin: 'null' }, undefined)).toBe(false);
  });

  it('stops listening to a frame that sends more than the limit in a second, for good', () => {
    let at = 0;
    const allow = makeMessageLimiter(() => at, 5);
    expect([1, 2, 3, 4, 5].map(allow)).toEqual([true, true, true, true, true]);
    expect(allow()).toBe(false);
    at += 5000;
    expect(allow()).toBe(false);
    // A frame that stays under the limit is heard across seconds.
    let later = 0;
    const calm = makeMessageLimiter(() => later, 5);
    for (let second = 0; second < 4; second += 1) {
      later = second * 1000;
      expect([1, 2, 3, 4, 5].map(calm)).toEqual([true, true, true, true, true]);
    }
  });
});

describe('the reader’s place as the program receives it', () => {
  const states: readonly PictureState[] = [{ upTo: 1 }, { upTo: 2, lit: ['a'] }, { lit: ['b', 'c'] }, { upTo: 4 }];

  it('is the prototype’s state: beat, t, beats, upTo, upToNext, lit and reduced', () => {
    expect(liveStateAt(states, 0, false)).toEqual({
      beat: 0,
      t: 0,
      beats: 4,
      upTo: 1,
      upToNext: 2,
      lit: [],
      reduced: false,
    });
    expect(liveStateAt(states, 1, false)).toMatchObject({ beat: 1, upTo: 2, upToNext: undefined, lit: ['a'] });
    expect(liveStateAt(states, 2, false)).toMatchObject({ beat: 2, upTo: undefined, upToNext: 4, lit: ['b', 'c'] });
  });

  it('is part-way to the next state between two whole numbers, to two decimals', () => {
    expect(liveStateAt(states, 0.3333, false)).toMatchObject({ beat: 0, t: 0.33, upTo: 1, upToNext: 2 });
    expect(liveStateAt(states, 2.999, false)).toMatchObject({ beat: 2, t: 1 });
    expect(liveStateAt(states, 1 + 1e-9, false)).toMatchObject({ beat: 1, t: 0 });
  });

  it('holds still under reduced motion, and says so', () => {
    expect(liveStateAt(states, 1.5, true)).toMatchObject({ beat: 1, t: 0, reduced: true });
  });

  it('keeps the last state as its own next, and holds a position that is out of range or not a number on the list', () => {
    expect(liveStateAt(states, 3, false)).toMatchObject({ beat: 3, t: 0, upTo: 4, upToNext: 4 });
    expect(liveStateAt(states, 9, false)).toMatchObject({ beat: 3, t: 0 });
    expect(liveStateAt(states, -2, false)).toMatchObject({ beat: 0, t: 0 });
    expect(liveStateAt(states, Number.NaN, false)).toMatchObject({ beat: 0, t: 0 });
    expect(liveStateAt([{}], 0.5, false)).toMatchObject({ beat: 0, beats: 1, upTo: undefined, lit: [] });
    expect(liveStateAt([], 0, false)).toMatchObject({ beat: 0, beats: 0, lit: [] });
  });

  it('glides between neighbours, and takes a longer jump at once to the step before its end', () => {
    expect(glideOf(1, 2)).toEqual({ start: 1, end: 2 });
    expect(glideOf(2, 1)).toEqual({ start: 2, end: 1 });
    expect(glideOf(0, 4)).toEqual({ start: 3, end: 4 });
    expect(glideOf(5, 1)).toEqual({ start: 2, end: 1 });
    expect(glideOf(2, 2)).toEqual({ start: 2, end: 2 });
  });
});
