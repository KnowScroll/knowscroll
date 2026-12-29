import { describe, expect, it } from 'vitest';
import { tidyStage } from './stage-tidy.js';

const TEXT = { whole: 'The chain.', paragraphs: new Map([['p1', 'The chain.']]) };

describe('tidying a bench', () => {
  it.each([
    [
      {
        points: [
          [1, 1],
          [9, 9],
        ],
        width: 3,
      },
      'line',
    ],
    [
      {
        points: [
          [1, 1],
          [9, 9],
          [1, 9],
        ],
      },
      'shape',
    ],
    [{ from: [1, 1], to: [9, 9] }, 'bar'],
    [{ at: [5, 5], r: 4 }, 'circle'],
    [{ at: [5, 5], r: 4, width: 1 }, 'ring'],
    [{ draw: 'cut', from: [1, 1], to: [9, 9] }, 'cut'],
  ])('reads what a stroke is from its fields: %j', (stroke, draw) => {
    const bench = { kind: 'bench', parts: [{ id: 'chain', strokes: [stroke] }], beats: [{ p: 'p1' }] };
    expect(tidyStage(bench, TEXT)).toMatchObject({ parts: [{ strokes: [{ draw }] }] });
  });
});

describe('tidying a scene', () => {
  const beatOf = (beat: object) =>
    tidyStage({ kind: 'scene', things: { hall: { is: 'house' } }, beats: [{ p: 'p1', ...beat }] }, TEXT);
  it('lets two meet who were named otherwise', () => {
    expect(beatOf({ shot: 'meet', main: 'larva', right: 'man' })).toMatchObject({
      beats: [{ left: 'larva', right: 'man' }],
    });
    expect(beatOf({ shot: 'meet', left: 'larva', main: 'man' })).toMatchObject({
      beats: [{ left: 'larva', right: 'man' }],
    });
  });
  it('knows many scientists by the look of one, and leaves another look to the writer', () => {
    const stage = (look: string) => ({ kind: 'scene', things: { men: { is: 'person', look } }, beats: [] });
    expect(tidyStage(stage('scientists'), TEXT)).toMatchObject({ things: { men: { look: 'scientist' } } });
    expect(tidyStage(stage('wizard'), TEXT)).toMatchObject({ things: { men: { look: 'wizard' } } });
  });
});
