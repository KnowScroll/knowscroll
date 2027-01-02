import { expect, it } from 'vitest';
import { anchorIsMoment, momentAnchorOf } from './index.js';

it('a moment is anchored by its paragraph and a hash, with no words, and only that exact anchor is the moment', () => {
  const moment = { stopId: 'p2', quote: 'Distance has nothing to do with it.' };
  const anchor = momentAnchorOf(moment);
  expect(anchor).toMatchObject({ kind: 'scroll_passage', blockId: 'p2', start: 0, end: moment.quote.length });
  expect(anchor.quoteHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(anchor)).not.toContain('Distance');
  expect(anchorIsMoment(moment, anchor)).toBe(true);
  expect(anchorIsMoment(moment, { ...anchor, end: anchor.end - 1 })).toBe(false);
  expect(anchorIsMoment(moment, { ...anchor, start: 1 })).toBe(false);
  expect(anchorIsMoment(moment, { ...anchor, quoteHash: 'a'.repeat(64) })).toBe(false);
});
