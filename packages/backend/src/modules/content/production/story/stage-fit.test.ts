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
  it('takes a ship to the open sea, and leaves a coach on the land', () => {
    const map = (by: string) => ({
      kind: 'map',
      land: 'coast-east',
      light: 'day',
      places: {
        here: { name: 'Hull', where: 'west', as: 'port' },
        there: { name: 'Bergen', where: 'east', as: 'port' },
      },
      beats: [{ p: 'p1', show: ['here', 'there'], travel: { by, from: 'here', to: 'there' } }],
    });
    expect(fitStage(map('ship'), 'here')).toMatchObject({ land: 'open-sea' });
    expect(fitStage(map('coach'), 'here')).toMatchObject({ land: 'coast-east' });
  });
  it('lets a picture stay that was asked for twice in a row, and leaves one that changes', () => {
    const stage = {
      ...hall({}),
      beats: [
        { p: 'p1', shot: 'alone', main: 'king' },
        { p: 'p2', shot: 'alone', main: 'king' },
        { p: 'p3', shot: 'alone', main: 'king', now: { king: 'pointing' } },
      ],
    };
    expect(fitStage(stage, 'watch')).toHaveProperty('beats', [
      stage.beats[0],
      { p: 'p2', shot: 'hold' },
      stage.beats[2],
    ]);
  });
  it('does not touch what has no right shape', () => {
    expect(fitStage({ kind: 'scene' }, 'watch')).toEqual({ kind: 'scene' });
  });
});
