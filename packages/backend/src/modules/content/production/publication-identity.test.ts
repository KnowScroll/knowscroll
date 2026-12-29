import { describe, expect, it } from 'vitest';
import { libraryIdentity } from './publication-identity.js';

describe('libraryIdentity', () => {
  it('is factual, with the recipe’s own asset and explanation', () => {
    expect(libraryIdentity({ assetId: 'asset-1', explanationUnitId: 'unit-1' })).toEqual({
      assetId: 'asset-1',
      explanationUnitId: 'unit-1',
      kicker: 'A closer look',
      framing: { kind: 'factual' },
    });
  });
});
