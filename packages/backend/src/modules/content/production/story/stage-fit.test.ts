import { describe, expect, it } from 'vitest';
import { fitStage } from './stage-fit.js';

const hall = (beat: object) => ({
  kind: 'scene',
  place: 'hall',
  light: 'day',
  weather: 'clear',
  things: { palace: { is: 'palace' }, king: { is: 'person', look: 'king' }, watch: { is: 'clock', look: 'pocket' } },
  beats: [{ p: 'p1', ...beat }],
});

describe('what code puts right in a stage', () => {
  it('leaves a palace out of a room when the picture has enough without it', () => {
    const beat = { shot: 'wide', things: ['palace', 'king', 'watch'], now: { palace: 'lit', king: 'pointing' } };
    expect(fitStage(hall(beat), 'watch')).toMatchObject({
      things: { king: {}, watch: {} },
      beats: [{ things: ['king', 'watch'], now: { king: 'pointing' } }],
    });
    expect(fitStage(hall(beat), 'watch')).not.toHaveProperty('things.palace');
  });
  it('leaves it to the writer when the picture is about the palace', () => {
    expect(fitStage(hall({ shot: 'beside', main: 'palace', small: 'king' }), 'watch')).toHaveProperty('things.palace');
  });
  it('does not touch what has no right shape', () => {
    expect(fitStage({ kind: 'scene' }, 'watch')).toEqual({ kind: 'scene' });
  });
});
