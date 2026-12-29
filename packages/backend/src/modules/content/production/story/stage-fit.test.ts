import { describe, expect, it } from 'vitest';
import { measuredOut } from './stage-bends.js';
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
  it('measures the new course of a wire out in as many points as it had, and drops a state that no piece has', () => {
    const bench = {
      kind: 'bench',
      sheet: 'paper',
      words: 'a lamp',
      parts: [
        { id: 'glass', is: 'tube', at: [50, 50], size: [90, 90] },
        {
          id: 'wire',
          strokes: [
            {
              draw: 'line',
              points: [
                [10, 10],
                [50, 50],
                [90, 90],
              ],
              width: 2,
              tone: 'ink',
            },
          ],
        },
      ],
      beats: [
        {
          p: 'p1',
          moves: [
            { do: 'become', part: 'glass', state: 'narrow' },
            {
              do: 'bend',
              part: 'wire',
              points: [
                [10, 90],
                [90, 90],
              ],
            },
          ],
        },
      ],
    };
    expect(fitStage(bench, 'wire')).toMatchObject({
      beats: [
        {
          moves: [
            {
              do: 'bend',
              points: [
                [10, 90],
                [50, 90],
                [90, 90],
              ],
            },
          ],
        },
      ],
    });
    expect(
      measuredOut(
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
        ],
        8,
        true,
      ),
    ).toHaveLength(8);
  });
  it('leaves the yellow to the thread of the story', () => {
    const wire = (id: string, tone: string) => ({ id, strokes: [{ draw: 'circle', at: [50, 50], r: 40, tone }] });
    const bench = {
      kind: 'bench',
      sheet: 'paper',
      words: 'two wires',
      parts: [wire('upper', 'thread'), wire('lower', 'thread')],
      beats: [{ p: 'p1' }],
    };
    expect(fitStage(bench, 'upper')).toMatchObject({
      parts: [{ strokes: [{ tone: 'thread' }] }, { strokes: [{ tone: 'ink' }] }],
    });
    const plain = { ...bench, parts: [wire('upper', 'ink'), wire('lower', 'ink')] };
    expect(fitStage(plain, 'lower')).toMatchObject({
      parts: [{ strokes: [{ tone: 'ink' }] }, { strokes: [{ tone: 'thread' }] }],
    });
  });
  it('lets what comes and goes within one paragraph be seen until the next', () => {
    const steam = { id: 'steam', is: 'steam', at: [50, 50], size: [60, 60], hidden: true };
    const bench = {
      kind: 'bench',
      sheet: 'paper',
      words: 'an engine',
      parts: [{ id: 'barrel', is: 'tube', at: [50, 50], size: [90, 90] }, steam],
      beats: [
        {
          p: 'p1',
          moves: [
            { do: 'show', part: 'steam' },
            { do: 'slide', part: 'steam', right: 4, down: 0 },
            { do: 'hide', part: 'steam' },
          ],
        },
        { p: 'p2' },
      ],
    };
    expect(fitStage(bench, 'barrel')).toMatchObject({
      beats: [{ moves: [{ do: 'show' }, { do: 'slide' }] }, { p: 'p2', moves: [{ do: 'hide', part: 'steam' }] }],
    });
  });
  it('does not touch what has no right shape', () => {
    expect(fitStage({ kind: 'scene' }, 'watch')).toEqual({ kind: 'scene' });
  });
});
