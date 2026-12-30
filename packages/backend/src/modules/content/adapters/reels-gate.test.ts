import { byFeature } from '@knowscroll/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { PersonalScopeTx } from '../../identity/public.js';
import { gateReels, type ReelReads } from './reels-gate.js';

const scope = {} as PersonalScopeTx;
const ref = { assetId: '0199a000-0000-7000-8000-000000000001', assetRevision: 1 };
/** Stored on a session or an exposure while the person still had Reels. */
const stored = { documentSchemas: ['reel-document.v1', 'scroll-document.v3', 'offer-cover.v2'], blocks: {} };
const withoutReel = { ...stored, documentSchemas: ['scroll-document.v3', 'offer-cover.v2'] };

function reads(reels: 'on' | 'hidden') {
  const under = {
    readDiscoveryCandidates: vi.fn(() => Promise.resolve([])),
    readExactEncounter: vi.fn(() => Promise.resolve(undefined)),
    readOfferEncounter: vi.fn(() => Promise.resolve(undefined)),
    readRegionCandidates: vi.fn(() => Promise.resolve({ kind: 'unsupported' as const })),
    lockRegionCandidates: vi.fn(() => Promise.resolve(false)),
    lockCurrentEncounters: vi.fn(() => Promise.resolve([])),
    readLibraryReels: vi.fn(() => Promise.resolve([{ ...ref, title: 'A Reel', durationMs: 30_000 }])),
    readReelForScroll: vi.fn(() => Promise.resolve({ recipeKey: 'tides', releasedReel: null })),
    findOpenableAsset: vi.fn((_scope: PersonalScopeTx, assetId: string) =>
      Promise.resolve({ assetId, kind: 'reel' as const, admitted: true, revision: 1, documentSha256: 'a' }),
    ),
  } satisfies ReelReads;
  const standing = { admin: false, features: byFeature((name) => (name === 'reels' ? reels : 'on')) };
  return { under, gated: gateReels(under, () => Promise.resolve(standing)) };
}

describe('Reels as one person gets them', () => {
  it('takes the Reel out of the capabilities, also stored ones, for somebody without Reels', async () => {
    const { under, gated } = reads('hidden');
    const region = { topicId: 'earth.seasons', facetId: 'axial-tilt', truthStatus: 'factual' as const };
    await gated.readExactEncounter(scope, { ...ref, capabilities: stored });
    await gated.readOfferEncounter(scope, { ...ref, capabilities: stored });
    await gated.readRegionCandidates(scope, { ...region, capabilities: stored });
    await gated.lockRegionCandidates(scope, { ...region, capabilities: stored, candidates: [] });
    await gated.lockCurrentEncounters(scope, { refs: [ref], capabilities: stored });
    for (const read of [
      under.readExactEncounter,
      under.readOfferEncounter,
      under.readRegionCandidates,
      under.lockRegionCandidates,
      under.lockCurrentEncounters,
    ])
      expect(read).toHaveBeenCalledExactlyOnceWith(scope, expect.objectContaining({ capabilities: withoutReel }));
  });

  it('looks for Scrolls only, and for nothing when only Reels are asked for', async () => {
    const { under, gated } = reads('hidden');
    await gated.readDiscoveryCandidates(scope, {
      languages: ['en'],
      formats: ['reel', 'scroll'],
      capabilities: stored,
    });
    expect(under.readDiscoveryCandidates).toHaveBeenCalledExactlyOnceWith(
      scope,
      expect.objectContaining({ formats: ['scroll'] }),
    );
    await gated.readDiscoveryCandidates(scope, { languages: ['en'], formats: ['reel'], capabilities: stored });
    expect(under.readDiscoveryCandidates).toHaveBeenCalledOnce();
  });

  it('gives no Reel to watch together, none of a Scroll and none by its address', async () => {
    const { gated } = reads('hidden');
    expect(await gated.readLibraryReels(scope, { kind: 'planet', id: 'earth.seasons' }, 5)).toEqual([]);
    expect(await gated.readReelForScroll(scope, ref.assetId, 1)).toMatchObject({ recipeKey: null, releasedReel: null });
    expect(await gated.findOpenableAsset(scope, ref.assetId)).toBeUndefined();
  });

  it('changes nothing for somebody with Reels', async () => {
    const { under, gated } = reads('on');
    await gated.readExactEncounter(scope, { ...ref, capabilities: stored });
    expect(under.readExactEncounter).toHaveBeenCalledExactlyOnceWith(scope, { ...ref, capabilities: stored });
    expect(await gated.readLibraryReels(scope, { kind: 'planet', id: 'earth.seasons' }, 5)).toHaveLength(1);
    expect(await gated.findOpenableAsset(scope, ref.assetId)).toMatchObject({ kind: 'reel' });
  });
});
