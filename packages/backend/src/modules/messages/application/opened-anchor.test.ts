import { describe, expect, it } from 'vitest';
import { openedAnchor } from './opened-anchor.js';

describe('the anchor of an opened snippet', () => {
  it('shows the words stored when the passage was sent', () => {
    const resolved = { kind: 'scroll_passage', blockId: 'b2', start: 3, end: 8 } as const;
    const stored = { kind: 'scroll_passage', blockId: 'b1', start: 0, end: 5, quote: 'words', quoteHash: 'h' } as const;
    expect(openedAnchor(resolved, stored)).toEqual({ ...resolved, quote: 'words' });
  });

  it('leaves out an empty block label', () => {
    const resolved = { kind: 'scroll_block', blockId: 'b' } as const;
    const stored = { kind: 'scroll_block', blockId: 'b', blockType: 'diagram', blockVersion: 1, label: '' } as const;
    expect(openedAnchor(resolved, stored)).toEqual(resolved);
  });
});
