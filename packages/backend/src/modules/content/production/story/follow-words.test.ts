import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { followWords } from './follow-words.js';
import type { Page } from './pages.js';

const page = (id: string, text: string): Page => ({ id, text, see: text, quote: false });
const lamp = { is: 'lamp', state: 'lit' } as const;
const scene = (...beats: object[]): Staging =>
  ({
    language: STAGE_LANGUAGE_VERSION,
    thread: 'lamp',
    colour: 'yellow',
    stages: [{ kind: 'scene', place: 'study', light: 'day', weather: 'clear', moon: 'none', things: { lamp }, beats }],
    drawings: [],
  }) as unknown as Staging;
const alone = (p: string, more: object = {}) => ({ p, shot: 'alone', main: 'lamp', ...more });
const inHand = (p: string, more: object = {}) => ({ p, shot: 'in-hand', main: 'lamp', ...more });

describe('pictures that follow their words', () => {
  it('keep what happened in a picture that is gone, and move up', () => {
    const staging = scene(
      alone('p1'),
      inHand('p2', { now: { lamp: 'dark' }, light: 'night' }),
      alone('p4'),
      inHand('p5'),
    );
    const pages = [page('p1', 'It burns.'), page('p2', 'Dark.'), page('p3', 'Still dark.')];
    expect(followWords(staging, ['p1', 'p4', 'p5'], { title: 'The lamp', pages })?.stages[0]?.beats).toEqual([
      alone('p1'),
      alone('p2', { now: { lamp: 'dark' }, light: 'night' }),
      inHand('p3'),
    ]);
  });

  it('stay on the page that held them when the first one goes', () => {
    const held = { p: 'p3', shot: 'hold', now: { lamp: 'dark' } };
    const staging = scene(alone('p1'), inHand('p2', { light: 'night', number: '1900' }), held, alone('p4'));
    const pages = [page('p1', 'It burns.'), page('p2', 'It is dark.'), page('p3', 'Still dark.')];
    expect(followWords(staging, ['p1', 'p3', 'p4'], { title: 'The lamp', pages })?.stages[0]?.beats).toEqual([
      alone('p1'),
      inHand('p2', { now: { lamp: 'dark' }, light: 'night' }),
      alone('p3'),
    ]);
  });

  it('stay one picture when the page between two equal ones goes', () => {
    const pages = [page('p1', 'It burns.'), page('p2', 'It still burns.')];
    const held = [alone('p1'), { p: 'p2', shot: 'hold' }];
    const beatsOf = (staging: Staging, ...left: string[]) =>
      followWords(staging, left, { title: 'The lamp', pages })?.stages[0]?.beats;
    expect(beatsOf(scene(alone('p1'), inHand('p2'), alone('p3')), 'p1', 'p3')).toEqual(held);
    const andOn = scene(alone('p1'), inHand('p2'), alone('p3'), { p: 'p4', shot: 'hold' });
    expect(beatsOf(andOn, 'p1', 'p4')).toEqual(held);
  });

  it('stay one picture when all that told them apart was a number or a name that is gone', () => {
    const pages = [page('p1', 'It burns.'), page('p2', 'It still burns.'), page('p3', 'Out.')];
    for (const more of [{ number: '1900' }, { label: { on: 'lamp', text: 'Eilean Mor' } }]) {
      const staging = scene(alone('p1'), alone('p2', more), inHand('p3'));
      expect(followWords(staging, ['p1', 'p2', 'p3'], { title: 'The lamp', pages })?.stages[0]?.beats).toEqual([
        alone('p1'),
        { p: 'p2', shot: 'hold' },
        inHand('p3'),
      ]);
    }
  });

  it('lose a number and a name that nobody says any more', () => {
    const label = { on: 'lamp', text: 'Eilean Mor' };
    const staging = scene(alone('p1', { number: '15', label }), inHand('p2', { number: '1900' }));
    const pages = [page('p1', 'The lamp burns.'), page('p2', 'It was 1900.')];
    expect(followWords(staging, ['p1', 'p2'], { title: 'The lamp', pages })?.stages[0]?.beats).toEqual([
      alone('p1'),
      inHand('p2', { number: '1900' }),
    ]);
  });

  it('are none at all when the yellow thing is not in the last one any more', () => {
    const quote = { p: 'p2', shot: 'quote' };
    const staging = scene(alone('p1'), quote, inHand('p3'));
    const pages = [page('p1', 'It burns.'), page('p2', 'Said so.')];
    expect(followWords(staging, ['p1', 'p2'], { title: 'The lamp', pages })).toBeNull();
  });

  it('draw a sketch as it was, whichever of its pictures are left', () => {
    const [first, third] = [[[0, 0, 40, 0, 40, 40]], [[0, 0, 80, 0, 80, 80]]];
    const mark = (courses: unknown[], tone = 'ink') => ({ ink: 'fill', tone, courses });
    const beat = (p: string) => ({ p, shows: `What is seen in ${p}, cut open.` });
    const staging = {
      ...scene(),
      stages: [
        {
          kind: 'sketch',
          sheet: 'paper',
          words: 'a lamp, cut open',
          thread: true,
          beats: ['p1', 'p2', 'p3', 'p4'].map(beat),
          drawing: {
            marks: [mark([first, 0, third, 0], 'thread'), mark([first, null, null, null])],
            names: [
              [],
              [
                { text: 'oil', at: [3, 4] },
                { text: 'wick', at: [9, 4] },
              ],
              [],
              [],
            ],
          },
        },
      ],
    } as unknown as Staging;
    const pages = [page('p1', 'Oil.'), page('p2', 'More.'), page('p3', 'Less.')];
    const drawing = followWordsDrawing(followWords(staging, ['p2', 'p3', 'p4'], { title: 'The lamp', pages }));
    // The second picture had borrowed its paths from the first, which is gone. The mark of the first picture alone is gone too, and so is
    // the word that the text does not say any more.
    expect(drawing).toMatchObject({
      marks: [{ courses: [first, third, 0] }],
      names: [[{ text: 'oil' }], [], []],
    });
  });
});

function followWordsDrawing(staging: Staging | null): unknown {
  const stage = staging?.stages[0];
  return stage?.kind === 'sketch' ? stage.drawing : null;
}
