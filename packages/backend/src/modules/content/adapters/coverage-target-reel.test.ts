import { describe, expect, it } from 'vitest';
import {
  coverageTargetOfReel,
  twinClaimsSupported,
  type StoredReelRevision,
  type StoredTwinRevision,
} from './coverage-target-reel.js';

const ref = { assetId: '6f1c2b0e-3d6a-4a53-9a8a-0f4a1c9b2d11', assetRevision: 1 };
const twinAsset = { assetId: '7a2d3c1f-4e7b-4b64-8b9b-1a5b2d0c3e22', assetRevision: 3 };
const unit = 'fixture-unit';
const durationMs = 30_000;
const sentences = ['One two three four.', 'Five six.', 'Seven eight nine.', 'Ten eleven.'];

const brief = {
  version: 1,
  worldId: 'fixture-world',
  narration: sentences.map((text, index) => ({ text, claimIds: [`c${String(index + 1)}`] })),
  claims: sentences.map((_, index) => ({ id: `c${String(index + 1)}`, role: 'supporting' })),
  claimSources: sentences.map((_, index) => ({ claimId: `c${String(index + 1)}`, ...twinAsset })),
  criteria: { mustShow: [], mustNotShow: [], depictionPolicyVersion: 'policy-3' },
  style: { id: 'style', version: 1, text: 'plain' },
  title: 'Fixture',
  summary: 'Fixture',
};
const reel = (over: Partial<StoredReelRevision> = {}): StoredReelRevision => ({
  document: {
    schemaVersion: 'reel-document.v1',
    assetId: ref.assetId,
    revision: 1,
    title: 'Fixture',
    summary: 'Fixture',
    language: 'en',
    truthLabel: 'generated',
    fixture: false,
    captions: 'burned_in',
    mediaKey: `sha256/ab/${'a'.repeat(64)}.mp4`,
    durationMs,
    width: 1080,
    height: 1920,
  },
  document_sha256: 'b'.repeat(64),
  explanation_unit_id: unit,
  provenance_kind: 'cutroom_import',
  provenance_version: 'reel-provenance.v1',
  provenance: {
    schemaVersion: 'reel-provenance.v1',
    kind: 'cutroom_import',
    fixture: false,
    recipe: 'fixture-recipe',
    brief,
    twin: { ...twinAsset, explanationUnitId: unit },
  },
  reading_facts: {
    v: 2,
    reelDurationMs: durationMs,
    measuresVersion: 'reel-duration.v1',
    totalWeight: 0,
    estimatedReadingMs: durationMs,
    blocks: [],
    nested: [],
  },
  ...over,
});
const twin = (claims: { claimId: string; truthState: string }[] = [], over: Partial<StoredTwinRevision> = {}) => ({
  explanation_unit_id: unit,
  framing_kind: 'factual',
  provenance: { schemaVersion: 'scroll-provenance.v1', claims },
  ...over,
});
const claim = (truthState: string, claimId = 'claim-1') => ({ claimId, truthState });

describe('the claims a Reel’s twin makes decide whether a Reel’s segments are supported (#674, slice 5.1)', () => {
  it('supports a twin whose every claim is documented or a synthesis, and one that makes no claim, as the Scroll rule does', () => {
    expect(twinClaimsSupported({ claims: [claim('documented'), claim('synthesis', 'claim-2')] })).toBe(true);
    expect(twinClaimsSupported({ claims: [] })).toBe(true);
  });

  it.each(['interpretation', 'disputed', 'modelled', 'counterfactual', 'fictional', 'unknown', ''])(
    'supports nothing when a claim of the twin is %j',
    (truthState) => {
      expect(twinClaimsSupported({ claims: [claim('documented'), claim(truthState, 'claim-2')] })).toBe(false);
    },
  );

  it('supports nothing from a provenance that does not list its claims', () => {
    for (const provenance of [undefined, null, {}, { claims: 'documented' }, { claims: [{ claimId: 'x' }] }])
      expect(twinClaimsSupported(provenance)).toBe(false);
  });

  it('makes every segment truth-supported for a documented twin, and none for a twin with an interpretation', () => {
    const supported = coverageTargetOfReel(reel(), twin([claim('documented')]), ref);
    expect(supported?.format).toBe('reel');
    expect(supported?.blocks.map((block) => block.truthSupported)).toEqual([true, true, true, true]);
    const unsupported = coverageTargetOfReel(
      reel(),
      twin([claim('documented'), claim('interpretation', 'claim-2')]),
      ref,
    );
    expect(unsupported?.blocks).toHaveLength(4);
    expect(unsupported?.blocks.map((block) => block.truthSupported)).toEqual([false, false, false, false]);
  });

  it('has no target when the twin is not served as a factual Scroll of the Reel’s unit, or the Reel is a fixture', () => {
    expect(coverageTargetOfReel(reel(), undefined, ref)).toBeUndefined();
    expect(coverageTargetOfReel(reel(), twin([], { framing_kind: 'hypothetical' }), ref)).toBeUndefined();
    expect(coverageTargetOfReel(reel(), twin([], { framing_kind: null }), ref)).toBeUndefined();
    expect(coverageTargetOfReel(reel(), twin([], { explanation_unit_id: 'another-unit' }), ref)).toBeUndefined();
    const fixture = reel();
    expect(
      coverageTargetOfReel({ ...fixture, document: { ...(fixture.document as object), fixture: true } }, twin(), ref),
    ).toBeUndefined();
  });
});

describe('a cutroom-v2 Reel’s segments are its shots, judged claim by claim (D-471, #910)', () => {
  const durationV2 = 30_000;
  const shots = [
    { n: 1, start_s: 0, end_s: 7.5, facts: ['f1'], lines: [] },
    { n: 2, start_s: 7.52, end_s: 15, facts: ['f2', 'f3'], lines: [] },
    { n: 3, start_s: 15, end_s: 22.5, facts: ['f4'], lines: [] },
    { n: 4, start_s: 22.5, end_s: 29.98, facts: [], lines: [] },
  ];
  const v2 = (over: Record<string, unknown> = {}, resultOver: Record<string, unknown> = {}) => ({
    schemaVersion: 'reel-provenance.v2',
    kind: 'cutroom_import',
    engine: 'cutroom-v2',
    contract: 'cutroom-v2.reel-result.v1',
    jobId: 'job-1',
    requestId: 'ks-dev-0123456789abcdef0123456789abcdef',
    attemptId: '8b1f0c2e-3d6a-4a53-9a8a-0f4a1c9b2d11',
    orderId: '9c2a1d3f-4e7b-4b64-8b9b-1a5b2d0c3e22',
    recipe: 'fixture-recipe',
    twin: { ...twinAsset, explanationUnitId: unit },
    research: false,
    suppliedFacts: [],
    result: {
      facts: ['f1', 'f2', 'f3', 'f4'].map((id) => ({ id, text: id, source: id === 'f3' ? 'derived' : 'twin' })),
      shots,
      review: {},
      credits: [],
      approved: true,
      ...resultOver,
    },
    mediaSha256: 'a'.repeat(64),
    probe: { durationMs: durationV2 },
    witness: 'engine-attested, not independent',
    fixture: false,
    ...over,
  });
  const v2Reel = (provenance: unknown = v2(), over: Partial<StoredReelRevision> = {}) =>
    reel({ provenance_version: 'reel-provenance.v2', provenance, ...over });
  const allClaims = ['f1', 'f2', 'f3', 'f4'].map((id) => claim('documented', id));

  it('cuts one segment for each shot with the shot’s real times, tiling the Reel, under rule v2', () => {
    const target = coverageTargetOfReel(v2Reel(), twin(allClaims), ref);
    expect(target?.reelRule).toBe('reel-recipe-coverage.v2');
    expect(target?.blocks.map((block) => [block.id, block.span])).toEqual([
      ['s1', [0, 7500]],
      ['s2', [7500, 15_000]],
      ['s3', [15_000, 22_500]],
      ['s4', [22_500, durationV2]],
    ]);
  });

  it('judges each segment by its own claims: an interpretation elsewhere in the twin does not take it out', () => {
    const target = coverageTargetOfReel(
      v2Reel(),
      twin([
        claim('documented', 'f1'),
        claim('interpretation', 'f2'),
        claim('documented', 'f3'),
        claim('synthesis', 'f4'),
        claim('interpretation', 'other'),
      ]),
      ref,
    );
    // s1 documented; s2 cites an interpretation and a derived fact; s3 cites a synthesis; s4 cites nothing.
    expect(target?.blocks.map((block) => block.truthSupported)).toEqual([true, false, true, false]);
  });

  it('makes a segment ineligible for a derived fact or a claim the twin does not make', () => {
    const target = coverageTargetOfReel(
      v2Reel(),
      twin([claim('documented', 'f1'), claim('documented', 'f2'), claim('documented', 'f3')]),
      ref,
    );
    // f3 is derived (s2); f4 is unknown to the twin (s3).
    expect(target?.blocks.map((block) => block.truthSupported)).toEqual([true, false, false, false]);
  });

  it('says a research Reel is one and gives it no segments, even with no twin to read', () => {
    const research = coverageTargetOfReel(v2Reel(v2({ research: true })), undefined, ref);
    expect(research).toMatchObject({ research: true, blocks: [] });
  });

  it('has no target for test material even when its fixture flag is false', () => {
    const material = v2Reel(v2({ testMaterial: { source: 'cutroom-v2 var/runs', run: 'r1', cut: 1 } }));
    expect(coverageTargetOfReel(material, twin(allClaims), ref)).toBeUndefined();
  });

  it('has no target for a fixture, a Reel whose shots cannot tile it, or a twin that is not the Reel’s unit', () => {
    expect(coverageTargetOfReel(v2Reel(v2({ fixture: true })), twin(allClaims), ref)).toBeUndefined();
    const misnumbered = v2({}, { shots: shots.map((shot) => ({ ...shot, n: shot.n + 1 })) });
    expect(coverageTargetOfReel(v2Reel(misnumbered), twin(allClaims), ref)).toBeUndefined();
    const zero = v2({}, { shots: shots.map((shot, index) => (index === 1 ? { ...shot, end_s: 7.5 } : shot)) });
    expect(coverageTargetOfReel(v2Reel(zero), twin(allClaims), ref)).toBeUndefined();
    expect(
      coverageTargetOfReel(v2Reel(), twin(allClaims, { explanation_unit_id: 'another-unit' }), ref),
    ).toBeUndefined();
    expect(coverageTargetOfReel(v2Reel(), undefined, ref)).toBeUndefined();
  });

  it('leaves a v1 Reel under rule v1', () => {
    expect(coverageTargetOfReel(reel(), twin([claim('documented')]), ref)?.reelRule).toBeUndefined();
  });
});
