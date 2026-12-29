import { Staging, STAGE_LANGUAGE_VERSION } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { sketchedPeople } from './sketched-people.js';

const showing = (...shows: string[]) =>
  sketchedPeople(
    Staging.parse({
      language: STAGE_LANGUAGE_VERSION,
      thread: 'pump',
      drawings: [],
      stages: shows.map((each, index) => ({
        kind: 'sketch',
        sheet: 'paper',
        words: 'a pump, cut open',
        thread: true,
        beats: [{ p: `p${String(index + 1)}`, shows: each }],
        drawing: { marks: [{ ink: 'fill', tone: 'thread', courses: [[[0, 0, 100, 0, 100, 100]]] }], names: [[]] },
      })),
    }),
  ).map(({ at }) => at);

describe('people in a sketch', () => {
  it('are found where somebody stands or works', () => {
    const things = 'A plate on a rod fits inside the tube, and a hand pushes it half way down.';
    expect(showing(things, 'Two men hold a pole across the pump.')).toEqual(['stages.1.beats.0.shows']);
    expect(showing('He walks up to the pump.')).toHaveLength(1);
    expect(
      showing('Captain Harvie stands on it.', 'Four gentlemen look on.', 'Loewi sits beside the pump.'),
    ).toHaveLength(3);
  });
  it('are not the hand that works a thing, nor a word that only holds one', () => {
    expect(showing('An arm turns the wheel. The human heart hangs in it, and then the theatre.')).toEqual([]);
    expect(
      showing(
        'Pale round cells crowd around its tip, and they part.',
        "The king's seal hangs from the letter.",
        'Light bends as it enters the glass.',
      ),
    ).toEqual([]);
  });
});
