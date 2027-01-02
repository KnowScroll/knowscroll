import { describe, expect, it } from 'vitest';
import { openedAnchor } from './opened-anchor.js';

describe('the anchor of an opened snippet', () => {
  it('shows the words stored when the passage was sent', () => {
    const resolved = { kind: 'scroll_passage', blockId: 'b2', start: 3, end: 8 } as const;
    const stored = { kind: 'scroll_passage', blockId: 'b1', start: 0, end: 5, quote: 'words', quoteHash: 'h' } as const;
    expect(openedAnchor(resolved, stored)).toEqual({ ...resolved, quote: 'words' });
  });

  it('opens a Reel at the moment that was sent', () => {
    const range = { kind: 'reel_range', startMs: 1_000, endMs: 4_000 } as const;
    expect(openedAnchor(range, range)).toEqual(range);
  });
});
