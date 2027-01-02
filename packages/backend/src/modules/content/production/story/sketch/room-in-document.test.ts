import { SCROLL_SIZE } from '@knowscroll/scroll-model';
import { STAGE_LANGUAGE_VERSION, type Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { shareOf } from './draw-sketches.js';
import { weightOf } from './sketch-writer.js';

/** The most that the words and the pictures from the library took in the 82 stories of the first library was 6 KB. */
const WORDS = 16 * 1024;

function staging(sketches: number, pointsInThings: number): Staging {
  const paths = [Array.from({ length: pointsInThings }, () => 1234)];
  const heap = { id: 'heap.v1', words: 'a heap of beads', height: 30, rest: 'table' as const };
  return {
    language: STAGE_LANGUAGE_VERSION,
    thread: 'heap',
    colour: 'yellow',
    stages: Array.from({ length: sketches }, (_, at) => ({
      kind: 'sketch' as const,
      sheet: 'paper' as const,
      words: 'a pump, cut open',
      thread: false,
      beats: [{ p: `p${String(at + 1)}`, shows: 'The plate stands high.' }],
      drawing: { marks: [], names: [[]] },
    })),
    drawings: pointsInThings === 0 ? [] : [{ ...heap, marks: [{ ink: 'fill', tone: 'ink', paths }] }],
  };
}

describe('the room that one sketch has in the document of its Scroll', () => {
  it.each([
    ['many sketches and nothing else', 11, 0],
    ['a heavy thing made for the story beside them', 8, 14_000],
  ])('leaves room for everything: %s', (_, sketches, points) => {
    const wanted = staging(sketches, points);
    const whole = shareOf(wanted) * sketches + weightOf(wanted.drawings) + WORDS;
    expect(whole).toBeLessThanOrEqual(SCROLL_SIZE.bytes);
    expect(whole).toBeGreaterThan(SCROLL_SIZE.bytes - sketches);
  });
  it('is never more than half of it, so that a story with one sketch stays light', () => {
    expect(shareOf(staging(1, 0))).toBe(shareOf(staging(2, 0)));
  });
});
