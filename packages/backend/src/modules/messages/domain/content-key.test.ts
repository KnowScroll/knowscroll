import { describe, expect, it } from 'vitest';
import { contentKey } from './content-key.js';

describe('the key of a content revision', () => {
  it('tells revisions of one asset apart', () => {
    expect(contentKey({ assetId: 'a', assetRevision: 2 })).toBe('a:2');
  });
});
