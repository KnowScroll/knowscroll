import { describe, expect, it } from 'vitest';
import { tidyStage } from './stage-tidy.js';

const TEXT = { whole: 'The chain.', paragraphs: new Map([['p1', 'The chain.']]) };

describe('tidying a scene', () => {
  it('gives a night the moon that its pages tell of', () => {
    const text = { whole: 'They sailed at full moon.', paragraphs: new Map([['p1', 'They sailed at full moon.']]) };
    const night = { kind: 'scene', things: {}, beats: [{ p: 'p1', shot: 'hold' }] };
    expect(tidyStage(night, text)).toMatchObject({ moon: 'full' });
    expect(tidyStage(night, TEXT)).not.toHaveProperty('moon');
  });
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
