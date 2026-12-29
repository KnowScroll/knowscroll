import { describe, expect, it } from 'vitest';
import { canonicalSha256 } from '@knowscroll/scroll-model';
import { seedSnapshot } from './catalogue/seed.js';
import { LIBRARY_SYSTEMS } from './library/index.js';
import { validateCoverageMapping, type CoverageTarget } from './coverage.js';
import { MIN_BODY_BLOCKS, planRecipeCoverage } from './recipe-coverage.js';

const hash = 'a'.repeat(64);
const meaningHash = 'b'.repeat(64);
const plan = seedSnapshot(LIBRARY_SYSTEMS, canonicalSha256);
const catalogue = {
  sha256: hash,
  meaningSha256: (topicId: string, facetId: string) => (plan.meaning(topicId, facetId) ? meaningHash : undefined),
  acceptsMeaning: (topicId: string, facetId: string, sha256: string) =>
    plan.meaning(topicId, facetId) !== undefined && sha256 === meaningHash,
};
const recipe = { topicId: 'earth.seasons', facetId: 'earth.seasons.axial-tilt' } as const;

type Block = CoverageTarget['blocks'][number];
const body = (id: string, overrides: Partial<Block> = {}): Block => ({
  id,
  type: 'story-paragraph',
  nested: false,
  truthSupported: true,
  ...overrides,
});
function targetOf(blocks: readonly Block[]): CoverageTarget {
  return {
    documentSha256: hash,
    provenanceSha256: hash,
    explanationUnitId: 'fixture-unit',
    framing: 'factual',
    framingSha256: hash,
    readingFactsVersion: 5,
    readingFactsSha256: hash,
    blocks,
  };
}
const sixBodyBlocks = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map((id) => body(id));

function plannedBindings(plan: ReturnType<typeof planRecipeCoverage>) {
  if (plan.kind !== 'planned') throw new Error(`expected a plan, got ${plan.code}`);
  return plan.mapping.bindings;
}

describe('recipe coverage rule (synthetic targets, no stored data)', () => {
  it('binds the primary facet to the first, middle and last eligible blocks', () => {
    const plan = planRecipeCoverage(recipe, targetOf(sixBodyBlocks), catalogue);
    expect(plannedBindings(plan)).toEqual([
      {
        topicId: 'earth.seasons',
        facetId: 'earth.seasons.axial-tilt',
        meaningSha256: meaningHash,
        requiredBlockIds: ['b1', 'b3', 'b6'],
      },
    ]);
  });

  it('skips what cites nothing, and any unit that is no paragraph of a Scroll', () => {
    const blocks = [
      body('beat', { type: 'beat' }),
      body('a'),
      body('nested-child', { nested: true }),
      body('only-carries-on', { truthSupported: false }),
      body('b'),
      body('c'),
    ];
    expect(plannedBindings(planRecipeCoverage(recipe, targetOf(blocks), catalogue))[0]?.requiredBlockIds).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('binds a declared supporting facet to the closing two blocks and nothing else', () => {
    const withSupport = { ...recipe, supportingFacetId: 'earth.seasons.hemispheres' };
    const bindings = plannedBindings(planRecipeCoverage(withSupport, targetOf(sixBodyBlocks), catalogue));
    expect(bindings.map((binding) => [binding.facetId, binding.requiredBlockIds])).toEqual([
      ['earth.seasons.axial-tilt', ['b1', 'b3', 'b6']],
      ['earth.seasons.hemispheres', ['b5', 'b6']],
    ]);
  });

  it('ignores a supporting facet that repeats the primary one', () => {
    const repeated = { ...recipe, supportingFacetId: recipe.facetId };
    expect(plannedBindings(planRecipeCoverage(repeated, targetOf(sixBodyBlocks), catalogue))).toHaveLength(1);
  });

  it('takes every block of the smallest admissible document once', () => {
    const three = ['x', 'y', 'z'].map((id) => body(id));
    expect(MIN_BODY_BLOCKS).toBe(3);
    expect(plannedBindings(planRecipeCoverage(recipe, targetOf(three), catalogue))[0]?.requiredBlockIds).toEqual([
      'x',
      'y',
      'z',
    ]);
  });

  it('claims nothing when too few blocks could be met', () => {
    const plan = planRecipeCoverage(recipe, targetOf(sixBodyBlocks.slice(0, 2)), catalogue);
    expect(plan).toEqual({ kind: 'refused', code: 'too_few_body_blocks' });
    const unsupported = sixBodyBlocks.map((block) => ({ ...block, truthSupported: false }));
    expect(planRecipeCoverage(recipe, targetOf(unsupported), catalogue)).toEqual({
      kind: 'refused',
      code: 'too_few_body_blocks',
    });
  });

  it('refuses a facet the catalogue does not hold', () => {
    const plan = planRecipeCoverage(
      { ...recipe, facetId: 'earth.seasons.unknown' },
      targetOf(sixBodyBlocks),
      catalogue,
    );
    expect(plan).toEqual({ kind: 'refused', code: 'facet_not_in_catalogue' });
  });

  it('plans a mapping the shared admission validator accepts for the same target', () => {
    const target = targetOf(sixBodyBlocks);
    const withSupport = { ...recipe, supportingFacetId: 'earth.seasons.hemispheres' };
    const plan = planRecipeCoverage(withSupport, target, catalogue);
    if (plan.kind !== 'planned') throw new Error('expected a plan');
    expect(plan.rule).toBe('scroll-recipe-coverage.paragraphs.v1');
    expect(plan.mapping.readingFactsVersion).toBe(5);
    expect(() => validateCoverageMapping(plan.mapping, target, catalogue)).not.toThrow();
  });

  it('moves the picks onto paragraphs that cite, when those at the ends and in the middle do not', () => {
    const blocks = sixBodyBlocks.map((block) =>
      ['b1', 'b6'].includes(block.id) ? { ...block, truthSupported: false } : block,
    );
    const target = targetOf(blocks);
    const plan = planRecipeCoverage(recipe, target, catalogue);
    expect(plannedBindings(plan)[0]?.requiredBlockIds).toEqual(['b2', 'b3', 'b5']);
    if (plan.kind !== 'planned') return;
    const onSilent = {
      ...plan.mapping,
      bindings: [{ ...plan.mapping.bindings[0]!, requiredBlockIds: ['b1', 'b3', 'b5'] }],
    };
    expect(() => validateCoverageMapping(onSilent, target, catalogue)).toThrow('CONTENT_COVERAGE_LOCATOR_INVALID');
  });
});
