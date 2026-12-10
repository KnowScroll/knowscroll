import { z } from 'zod';
import { CONCEPT_CATALOGUE_VERSION } from './catalogue/types.js';
import { REEL_COVERAGE_POLICY, type CoverageCatalogue, type CoverageMapping, type CoverageTarget } from './coverage.js';
import type { LibraryRecipe } from './library/plan.js';
import type { CutroomV2Shot } from './cutroom-v2/provenance.js';
import { ReelBriefSchema } from './reel/script.js';

/**
 * The code rule that decides coverage for a Reel (#674, slice 5.1). Like `scroll-recipe-coverage.v1` it is
 * stored with the mapping as the basis of the decision, and no person or model approves it.
 */
export const REEL_RECIPE_COVERAGE_RULE = 'reel-recipe-coverage.v1' as const;
/**
 * The rule for a Reel made by cutroom-v2 (D-471): its segments are the shots, with the times the engine reports, and each
 * is judged by the claims it names. `reel-recipe-coverage.v1` stays for every Reel made from a script, unchanged.
 */
export const REEL_RECIPE_COVERAGE_RULE_V2 = 'reel-recipe-coverage.v2' as const;
export type ReelCoverageRule = typeof REEL_RECIPE_COVERAGE_RULE | typeof REEL_RECIPE_COVERAGE_RULE_V2;

/** Fewer eligible segments cannot show a viewer met the lesson, so no coverage is claimed. */
export const MIN_REEL_SEGMENTS = 3;
/** How many of the closing segments the supporting facet needs. */
const SUPPORTING_ANCHORS = 2;

/** What the stored provenance of a Reel published from an approved script says, as coverage needs it. */
export const ReelCoverageProvenanceSchema = z.looseObject({
  schemaVersion: z.literal('reel-provenance.v1'),
  kind: z.literal('cutroom_import'),
  fixture: z.literal(false),
  recipe: z.string().min(1).max(80),
  brief: ReelBriefSchema,
  twin: z.strictObject({
    assetId: z.uuid(),
    assetRevision: z.number().int().positive(),
    explanationUnitId: z.string().min(1).max(160),
  }),
});
export type ReelCoverageProvenance = z.infer<typeof ReelCoverageProvenanceSchema>;

/** One narration sentence of the script and the media window it is estimated to occupy. */
export interface ReelSegment {
  /** `s1` for the first sentence, in narration order. */
  readonly id: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly claimIds: readonly string[];
}

const wordCount = (text: string) => Math.max(1, text.trim().split(/\s+/).filter(Boolean).length);

/**
 * The segments of a Reel: one for each narration sentence, which is one shot (the script check demands it).
 * Cutroom reports no shot times, so a segment's window is estimated from its share of the narration's words
 * over the admitted duration: the first segment starts at 0, the last ends at the duration, and the windows
 * tile the Reel. The estimate is the reason a viewer's watching is judged against a widened window (the
 * Evidence module's `reel-segment-seen.v1`). The cut is part of rule `reel-recipe-coverage.v1`: another cut, such as one
 * from real shot times, is a new rule version. Pure and deterministic.
 */
export function reelSegmentsOf(brief: Pick<ReelCoverageProvenance['brief'], 'narration'>, durationMs: number) {
  const words = brief.narration.map((sentence) => wordCount(sentence.text));
  const total = words.reduce((sum, count) => sum + count, 0);
  let before = 0;
  return brief.narration.map((sentence, index): ReelSegment => {
    const startMs = Math.round((durationMs * before) / total);
    before += words[index]!;
    const endMs = Math.round((durationMs * before) / total);
    return { id: `s${String(index + 1)}`, startMs, endMs, claimIds: sentence.claimIds };
  });
}

/**
 * A segment can bind a facet only when every claim it cites is listed in the script and rests on the twin
 * Scroll at the revision the Reel was made from. The script check guarantees this for a shipped script; it is
 * decided again from the stored provenance, because coverage rests on what was stored.
 */
export function segmentIsSupported(segment: ReelSegment, provenance: ReelCoverageProvenance): boolean {
  const { claims, claimSources } = provenance.brief;
  return (
    segment.claimIds.length > 0 &&
    segment.claimIds.every(
      (claimId) =>
        claims.some((claim) => claim.id === claimId) &&
        claimSources.some(
          (source) =>
            source.claimId === claimId &&
            source.assetId === provenance.twin.assetId &&
            source.assetRevision === provenance.twin.assetRevision,
        ),
    )
  );
}

/**
 * The segments of a cutroom-v2 Reel under rule `reel-recipe-coverage.v2`: one for each shot, `s<n>`, with the shot's real
 * times in milliseconds and the fact ids it cites. The segments tile the Reel: the first starts at 0, each starts where the
 * one before ended (the engine's shots may differ from one another by a few hundredths of a second), and the last ends at the
 * duration. `undefined` when the shots cannot tile the Reel: numbered other than 1 to N, or a shot left with no time.
 * Pure and deterministic.
 */
export function reelShotSegmentsOf(
  shots: readonly Pick<CutroomV2Shot, 'n' | 'end_s' | 'facts'>[],
  durationMs: number,
): ReelSegment[] | undefined {
  let startMs = 0;
  const segments: ReelSegment[] = [];
  for (const [index, shot] of shots.entries()) {
    const last = index === shots.length - 1;
    const endMs = last ? durationMs : Math.min(Math.round(shot.end_s * 1000), durationMs);
    if (shot.n !== index + 1 || endMs <= startMs) return undefined;
    segments.push({ id: `s${String(shot.n)}`, startMs, endMs, claimIds: shot.facts });
    startMs = endMs;
  }
  return segments;
}

/**
 * A shot's segment can bind a facet only when it cites at least one fact and every one it cites is a claim of the twin
 * Scroll (at the revision the Reel rests on) that is documented or a synthesis, and not a fact the engine derived. Decided per
 * claim: an interpretation elsewhere in the twin does not take this segment out. `supportedClaimIds` are the twin's claims
 * that are documented or synthesis; `derivedFactIds` are the result's facts whose source is `derived`.
 */
export function shotSegmentIsSupported(
  segment: ReelSegment,
  supportedClaimIds: ReadonlySet<string>,
  derivedFactIds: ReadonlySet<string>,
): boolean {
  return (
    segment.claimIds.length > 0 &&
    segment.claimIds.every((claimId) => supportedClaimIds.has(claimId) && !derivedFactIds.has(claimId))
  );
}

export type ReelCoveragePlan =
  | { readonly kind: 'planned'; readonly mapping: CoverageMapping; readonly rule: ReelCoverageRule }
  | { readonly kind: 'refused'; readonly code: 'too_few_segments' | 'facet_not_in_catalogue' };

type RecipeFacets = Pick<LibraryRecipe, 'topicId' | 'facetId' | 'supportingFacetId'>;

/**
 * Binds a recipe's declared facets to segments of the stored Reel, as the Scroll rule binds them to blocks.
 *
 * - Eligible segments are the ones the target marks supported: under v1 the narration sentences whose claims are documented in
 *   the twin Scroll, under v2 the shots whose cited claims are each documented or a synthesis there. The `rule` is the one that
 *   cut the segments and is recorded as the basis of the decision; the binding itself is the same under both (the mapping stays
 *   `reel-static-coverage.v1`).
 * - The primary facet needs the first, middle and last eligible segment, so watching the opening never counts.
 * - The supporting facet, when declared, needs the last two eligible segments.
 *
 * The rule is structural, not semantic: it names which segments a viewer must have watched for the facet to
 * count, and cannot judge whether the film teaches it. Every binding carries the media window of each of its
 * segments, so the observed coverage can be judged from the mapping alone. Pure.
 */
export function planReelCoverage(
  recipe: RecipeFacets,
  target: CoverageTarget,
  catalogue: CoverageCatalogue,
  rule: ReelCoverageRule = REEL_RECIPE_COVERAGE_RULE,
): ReelCoveragePlan {
  const eligible = target.blocks.filter((block) => block.truthSupported && block.span !== undefined);
  if (eligible.length < MIN_REEL_SEGMENTS) return { kind: 'refused', code: 'too_few_segments' };

  const bindingOf = (facetId: string, segments: typeof eligible) => {
    const meaningSha256 = catalogue.meaningSha256(recipe.topicId, facetId);
    return meaningSha256 === undefined
      ? undefined
      : {
          topicId: recipe.topicId,
          facetId,
          meaningSha256,
          requiredBlockIds: segments.map((segment) => segment.id),
          requiredSpans: segments.map((segment): [number, number] => [segment.span![0], segment.span![1]]),
        };
  };
  const wanted = [{ facetId: recipe.facetId, segments: firstMiddleLast(eligible) }];
  if (recipe.supportingFacetId !== undefined && recipe.supportingFacetId !== recipe.facetId)
    wanted.push({ facetId: recipe.supportingFacetId, segments: eligible.slice(-SUPPORTING_ANCHORS) });

  const bindings: CoverageMapping['bindings'] = [];
  for (const { facetId, segments } of wanted) {
    const binding = bindingOf(facetId, segments);
    if (binding === undefined) return { kind: 'refused', code: 'facet_not_in_catalogue' };
    bindings.push(binding);
  }
  return {
    kind: 'planned',
    rule,
    mapping: {
      version: REEL_COVERAGE_POLICY,
      documentSha256: target.documentSha256,
      provenanceSha256: target.provenanceSha256,
      explanationUnitId: target.explanationUnitId,
      framing: 'factual',
      framingSha256: target.framingSha256,
      readingFactsVersion: 2,
      readingFactsSha256: target.readingFactsSha256,
      catalogueVersion: CONCEPT_CATALOGUE_VERSION,
      catalogueSha256: catalogue.sha256,
      bindings,
    },
  };
}

function firstMiddleLast<T>(items: readonly T[]): T[] {
  const middle = items[Math.floor((items.length - 1) / 2)];
  const picked = [items[0], middle, items.at(-1)];
  return picked.filter((item, index): item is T => item !== undefined && picked.indexOf(item) === index);
}
