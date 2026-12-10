import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readmitCoverageUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import { REEL_COVERAGE_POLICY } from '@knowscroll/backend/modules/content';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { insertCutroomV2Reel, setTwinClaims, type V2Shot } from '../support/cutroom-v2-reel.js';
import { geographyWorld, topic, facet, otherFacet, type GeographyWorld } from '../support/geography-world.js';
import { starterSource } from '../support/scroll.js';

/**
 * A cutroom-v2 Reel's coverage is decided from its real shot times, claim by claim (#910, D-471). The Reels are
 * inserted straight into the tables with `reel-provenance.v2`: no engine, no provider and no spend.
 */
const SHOTS: readonly V2Shot[] = [
  { start_s: 0, end_s: 4.2, facts: ['f1'] },
  { start_s: 4.2, end_s: 9.1, facts: ['f2'] },
  { start_s: 9.1, end_s: 13, facts: ['f3'] },
  { start_s: 13, end_s: 18.5, facts: ['f4'] },
  { start_s: 18.5, end_s: 24, facts: ['f5'] },
  { start_s: 24, end_s: 29.98, facts: ['f6'] },
];
const documented = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((claimId) => ({ claimId, truthState: 'documented' }));

describe('a cutroom-v2 Reel’s coverage (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('reel_coverage_v2');
  });
  afterAll(() => world.close());

  const db = () => world.database.db;
  const recipeOf = (unit: string) => ({ explanationUnitId: unit, topicId: topic, facetId: facet });
  /** A twin Scroll whose claims are `claims`, and a Reel of it. */
  async function reelOf(
    claims: readonly { claimId: string; truthState: string }[] = documented,
    options: Partial<Parameters<typeof insertCutroomV2Reel>[1]> = {},
    recipe: Partial<Parameters<typeof insertCutroomV2Reel>[2]> = {},
  ) {
    const fixture = await world.fixture(undefined, topic, [facet]);
    const twin = { assetId: fixture.assetId, revision: fixture.revision, unit: fixture.unit };
    await setTwinClaims(db(), twin, claims);
    const reel = await insertCutroomV2Reel(
      db(),
      { twin, shots: SHOTS, ...options },
      { ...recipeOf(twin.unit), ...recipe },
    );
    return { twin, reel };
  }
  const headsOf = (assetId: string) =>
    db()
      .selectFrom('content.coverage_revisions')
      .select(['revision', 'status', 'semantic_review_reference', 'mapping'])
      .where('asset_id', '=', assetId)
      .execute();
  const idsOf = async (assetId: string) => {
    const [head] = await headsOf(assetId);
    return (head!.mapping as { bindings: { requiredBlockIds: string[] }[] }).bindings.map((b) => b.requiredBlockIds);
  };

  it('maps the first, middle and last shot with their real times, under rule v2 and the Reel mapping policy', async () => {
    const { reel } = await reelOf(documented, {}, { supportingFacetId: otherFacet });
    expect(reel.outcome).toMatchObject({ kind: 'admitted', change: 'appended' });
    const heads = await headsOf(reel.assetId);
    expect(heads).toHaveLength(1);
    expect(heads[0]).toMatchObject({
      revision: 1,
      status: 'active',
      semantic_review_reference: `reel-recipe-coverage.v2:${reel.unit}`,
      mapping: {
        version: REEL_COVERAGE_POLICY,
        bindings: [
          {
            facetId: facet,
            requiredBlockIds: ['s1', 's3', 's6'],
            // The shot times, not an estimate from words: the last shot runs to the end of the Reel.
            requiredSpans: [
              [0, 4200],
              [9100, 13_000],
              [24_000, 30_000],
            ],
          },
          {
            facetId: otherFacet,
            requiredBlockIds: ['s5', 's6'],
            requiredSpans: [
              [18_500, 24_000],
              [24_000, 30_000],
            ],
          },
        ],
      },
    });
  });

  it.each([
    ['an interpretation claim', 'f2', { claimId: 'f2', truthState: 'interpretation' }, undefined],
    ['a derived fact', 'f2', undefined, { id: 'f2', source: 'derived' }],
  ] as const)(
    'leaves a segment out for %s, and only that segment, not the whole twin',
    async (_name, id, claim, derived) => {
      const claims = documented.map((c) => (claim && c.claimId === id ? claim : c));
      const facts = derived
        ? ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((f) => (f === id ? derived : { id: f }))
        : undefined;
      const { reel } = await reelOf(claims, facts ? { facts } : {});
      expect(reel.outcome).toMatchObject({ kind: 'admitted' });
      // s2 is out: the eligible segments are s1, s3, s4, s5, s6 and the middle of those is s4.
      expect(await idsOf(reel.assetId)).toEqual([['s1', 's4', 's6']]);
    },
  );

  it('leaves a segment out for an id the twin does not make, and binds nothing when fewer than three remain', async () => {
    const { reel } = await reelOf(documented, {
      shots: SHOTS.map((shot, index) => (index < 4 ? { ...shot, facts: ['not-a-claim'] } : shot)),
    });
    expect(reel.outcome).toEqual({ kind: 'not_admitted', code: 'too_few_segments' });
    expect(await headsOf(reel.assetId)).toEqual([]);
  });

  it('gives a shot that cites nothing no coverage', async () => {
    const { reel } = await reelOf(documented, {
      shots: SHOTS.map((shot, index) => (index === 0 ? { ...shot, facts: [] } : shot)),
    });
    expect(await idsOf(reel.assetId)).toEqual([['s2', 's4', 's6']]);
  });

  it('gives a research Reel no coverage: research_reel, in a unit of its own (D-465)', async () => {
    const { reel } = await reelOf(documented, { research: true });
    expect(reel.unit).toMatch(/^cutroom-v2-research-/);
    expect(reel.outcome).toEqual({ kind: 'not_admitted', code: 'research_reel' });
    expect(await headsOf(reel.assetId)).toEqual([]);
  });

  it('gives a Reel marked as test material no coverage', async () => {
    const { reel } = await reelOf(documented, { fixture: true });
    expect(reel.outcome).toEqual({ kind: 'not_admitted', code: 'target_unavailable' });
    expect(await headsOf(reel.assetId)).toEqual([]);
  });

  it.each(['corrected', 'withdrawn'] as const)('gives a Reel no coverage once its twin is %s', async (change) => {
    const unit = `ci-reel-v2-twin-${randomUUID()}`;
    const source = starterSource() as {
      assetId: string;
      reference: string;
      publication: { explanationUnitId: string };
      draft: { title: string };
    };
    source.assetId = randomUUID();
    source.reference = 'ci-reel-v2-twin';
    source.publication.explanationUnitId = unit;
    source.draft.title = 'Authored CI twin';
    const imported = await world.c.importScroll(source);
    if (imported.kind !== 'imported') throw new Error('CI twin import refused');
    const twin = { assetId: source.assetId, revision: imported.revision, unit };
    await setTwinClaims(db(), twin, documented);
    if (change === 'corrected')
      expect(
        await world.c.importScroll({ ...source, draft: { ...source.draft, title: 'Authored CI twin, corrected' } }),
      ).toMatchObject({ kind: 'imported', revision: twin.revision + 1 });
    else await db().updateTable('content.assets').set({ status: 'withdrawn' }).where('id', '=', twin.assetId).execute();
    const reel = await insertCutroomV2Reel(db(), { twin, shots: SHOTS }, recipeOf(unit));
    expect(reel.outcome).toEqual({ kind: 'not_admitted', code: 'target_unavailable' });
    expect(await headsOf(reel.assetId)).toEqual([]);
  });

  it('is decided again by `content readmit-coverage` from the stored shots, once, and a research Reel stays unmapped', async () => {
    const recipe = RECIPES['seasons-hemispheres'];
    const fixture = await world.fixture(recipe.explanationUnitId, recipe.topicId, [recipe.facetId]);
    const twin = { assetId: fixture.assetId, revision: fixture.revision, unit: fixture.unit };
    await setTwinClaims(db(), twin, documented);
    const reel = await insertCutroomV2Reel(db(), { twin, shots: SHOTS, recipe: 'seasons-hemispheres' }, recipe, false);
    const research = await insertCutroomV2Reel(
      db(),
      { twin, shots: SHOTS, recipe: 'seasons-hemispheres', research: true },
      recipe,
      false,
    );
    expect(await headsOf(reel.assetId)).toEqual([]);

    const dry = await readmitCoverageUseCase(db())({ dryRun: true });
    expect(dry).toMatchObject({ dryRun: true, appended: 1, skipped: { research_reel: 1 }, changedUnits: [] });
    expect(await headsOf(reel.assetId)).toEqual([]);

    const summary = await readmitCoverageUseCase(db())({ dryRun: false });
    expect(summary).toMatchObject({
      appended: 1,
      unchanged: 0,
      skipped: { research_reel: 1 },
      changedUnits: [recipe.explanationUnitId],
    });
    const [head] = await headsOf(reel.assetId);
    expect(head).toMatchObject({
      revision: 1,
      semantic_review_reference: `reel-recipe-coverage.v2:${recipe.explanationUnitId}`,
    });
    expect(await idsOf(reel.assetId)).toEqual([['s1', 's3', 's6']]);
    expect(await readmitCoverageUseCase(db())({ dryRun: false })).toMatchObject({
      appended: 0,
      unchanged: 1,
      changedUnits: [],
    });
    expect(await headsOf(research.assetId)).toEqual([]);
  });
});
