import { z } from 'zod';
import { CONCEPT_CATALOGUE_VERSION } from './catalogue/types.js';

export const COVERAGE_POLICY = 'scroll-static-coverage.v1' as const;
/**
 * The policy of a Reel's mapping (#674, slice 5.1). It is a different version from a Scroll's so the derived
 * region lookup, which keeps only `scroll-static-coverage.v1`, never lists a Reel as a Scroll of a place: a Reel
 * reaches a region only as the twin of a Scroll (D-404).
 */
export const REEL_COVERAGE_POLICY = 'reel-static-coverage.v1' as const;
/** The only unit a coverage locator of a Scroll may name: a paragraph, a quotation included. */
const COVERAGE_LOCATOR_TYPE = 'story-paragraph';
/** The only unit a coverage locator of a Reel may name: a segment, one narration sentence (one shot) of its script. */
const COVERAGE_LOCATOR_TYPE_REEL = 'segment';

/** Whether a coverage locator may name this unit of a target: it is read, it stands by itself and what it says is documented. */
export const mayBeLocated = (block: CoverageTarget['blocks'][number], format?: CoverageTarget['format']): boolean =>
  !block.nested &&
  block.truthSupported &&
  block.type === (format === 'reel' ? COVERAGE_LOCATOR_TYPE_REEL : COVERAGE_LOCATOR_TYPE);

const Hash = z.string().regex(/^[0-9a-f]{64}$/u);
const Ref = z.string().min(1).max(160);
const Id = z.uuid().transform((value) => value.toLowerCase());
export const CoverageRefSchema = z.strictObject({
  assetId: Id,
  assetRevision: z.number().int().positive().max(2147483647),
});
/** The media window, in milliseconds, one segment of a Reel is estimated to occupy. */
const SpanSchema = z
  .tuple([z.number().int().min(0).max(60_000), z.number().int().min(1).max(60_000)])
  .refine(([from, to]) => to > from);
export const CoverageMappingSchema = z
  .strictObject({
    version: z.union([z.literal(COVERAGE_POLICY), z.literal(REEL_COVERAGE_POLICY)]),
    documentSha256: Hash,
    provenanceSha256: Hash,
    explanationUnitId: Ref,
    framing: z.literal('factual'),
    framingSha256: Hash,
    /** 2 is a Reel's and 5 a Scroll's. A Scroll in a format of the past had 2, 3 or 4, and what people read in it stays theirs (D-536). */
    readingFactsVersion: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    readingFactsSha256: Hash,
    catalogueVersion: z.literal(CONCEPT_CATALOGUE_VERSION),
    catalogueSha256: Hash,
    bindings: z
      .array(
        z.strictObject({
          topicId: Ref,
          facetId: Ref,
          meaningSha256: Hash,
          requiredBlockIds: z.array(Ref).min(1).max(8),
          /** A Reel's binding names the media window of each required segment, in the order of `requiredBlockIds`. */
          requiredSpans: z.array(SpanSchema).min(1).max(8).optional(),
        }),
      )
      .min(1)
      .max(16),
  })
  .superRefine((mapping, context) => {
    const reel = mapping.version === REEL_COVERAGE_POLICY;
    const consistent = mapping.bindings.every((binding) =>
      reel ? binding.requiredSpans?.length === binding.requiredBlockIds.length : binding.requiredSpans === undefined,
    );
    if (!consistent || (reel && mapping.readingFactsVersion !== 2))
      context.addIssue({ code: 'custom', message: 'Inconsistent coverage mapping' });
  });
export const CoverageCommandSchema = CoverageRefSchema.extend({
  version: z.literal('content-coverage-command.v1'),
  expectedHeadRevision: z.number().int().min(0).max(2147483646),
  semanticReviewReference: z.string().min(1).max(240),
  change: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('admit'), mapping: CoverageMappingSchema }),
    z.strictObject({ kind: z.literal('retract') }),
  ]),
});
export const CoverageAuthoritySchema = CoverageRefSchema.extend({
  headRevision: z.number().int().positive().max(2147483647),
  mappingSha256: Hash,
});
export type CoverageRef = z.infer<typeof CoverageRefSchema>;
export type CoverageMapping = z.infer<typeof CoverageMappingSchema>;
export type CoverageCommand = z.infer<typeof CoverageCommandSchema>;
export type CoverageAuthority = z.infer<typeof CoverageAuthoritySchema>;
export interface CoverageTarget {
  /** `reel` for a Reel's segments; absent for a Scroll's blocks. */
  readonly format?: 'reel';
  /** The rule that cut a Reel's segments; absent means `reel-recipe-coverage.v1`. */
  readonly reelRule?: 'reel-recipe-coverage.v1' | 'reel-recipe-coverage.v2';
  /** A cutroom-v2 research Reel: made from the web, not from a twin's claims, so it is never mapped (D-465). */
  readonly research?: true;
  readonly documentSha256: string;
  readonly provenanceSha256: string;
  readonly explanationUnitId: string;
  readonly framing: string;
  readonly framingSha256: string;
  readonly readingFactsVersion: number;
  readonly readingFactsSha256: string;
  readonly blocks: readonly {
    readonly id: string;
    readonly type: string;
    readonly nested: boolean;
    readonly truthSupported: boolean;
    /** A Reel's segment: the media window it is estimated to occupy. Absent for a Scroll's blocks. */
    readonly span?: readonly [number, number];
  }[];
}
/**
 * The catalogue a coverage decision is made or read against: one release of it (`catalogueSha256` is the release's digest). A binding
 * pins the exact meaning of its topic and facet; `meaningSha256` is the identity of today's wording and `acceptsMeaning` also accepts
 * an earlier wording a revision declared to mean the same, so a wording-only edit loses no one's reading (D-419).
 */
export interface CoverageCatalogue {
  readonly sha256: string;
  readonly meaningSha256: (topicId: string, facetId: string) => string | undefined;
  readonly acceptsMeaning: (topicId: string, facetId: string, sha256: string) => boolean;
}

function assertTargetIdentity(map: CoverageMapping, target: CoverageTarget): void {
  if (
    (map.version === REEL_COVERAGE_POLICY) !== (target.format === 'reel') ||
    map.documentSha256 !== target.documentSha256 ||
    map.provenanceSha256 !== target.provenanceSha256 ||
    map.explanationUnitId !== target.explanationUnitId ||
    map.framing !== target.framing ||
    map.framingSha256 !== target.framingSha256 ||
    map.readingFactsVersion !== target.readingFactsVersion ||
    map.readingFactsSha256 !== target.readingFactsSha256
  )
    throw new Error('CONTENT_COVERAGE_IDENTITY_MISMATCH');
}

/** The stored document never changes, so a locator that does not fit it means corrupt data. */
function assertLocators(binding: CoverageMapping['bindings'][number], target: CoverageTarget): void {
  if (new Set(binding.requiredBlockIds).size !== binding.requiredBlockIds.length)
    throw new Error('CONTENT_COVERAGE_BINDING_INVALID');
  binding.requiredBlockIds.forEach((id, index) => {
    const block = target.blocks.find((entry) => entry.id === id);
    if (!block || !mayBeLocated(block, target.format)) throw new Error('CONTENT_COVERAGE_LOCATOR_INVALID');
    // A Reel's binding carries the window of each segment, and it must be the window the stored Reel gives it.
    if (target.format === 'reel') {
      const span = binding.requiredSpans?.[index];
      if (!span || span[0] !== block.span?.[0] || span[1] !== block.span[1])
        throw new Error('CONTENT_COVERAGE_LOCATOR_INVALID');
    }
  });
}

/**
 * Admission check of a mapping decided against the current catalogue. Strict: the catalogue digest,
 * every binding's meaning and every locator must match. No visibility, qualification or personal
 * state is inferred.
 */
export function validateCoverageMapping(
  map: CoverageMapping,
  target: CoverageTarget,
  catalogue: CoverageCatalogue,
): void {
  assertTargetIdentity(map, target);
  if (map.catalogueSha256 !== catalogue.sha256) throw new Error('CONTENT_COVERAGE_IDENTITY_MISMATCH');
  const bindings = new Set<string>();
  for (const binding of map.bindings) {
    const key = JSON.stringify([binding.topicId, binding.facetId]);
    if (bindings.has(key) || binding.meaningSha256 !== catalogue.meaningSha256(binding.topicId, binding.facetId))
      throw new Error('CONTENT_COVERAGE_BINDING_INVALID');
    bindings.add(key);
    assertLocators(binding, target);
  }
}

/**
 * Read-time view of a stored mapping. The catalogue digest is not compared, because the catalogue grows
 * and every release changes it. Each binding pins its own facet meaning instead: a binding whose facet
 * has vanished or changed meaning since admission is dropped, never thrown on, so the mapping stays
 * readable and that facet is simply unmapped until coverage is admitted again. A binding decided against an earlier
 * wording that a revision declared the same meaning is kept. Target identity and
 * locators still must match the immutable document: a mismatch there is corrupt data and throws.
 */
export function currentCoverageMapping(
  map: CoverageMapping,
  target: CoverageTarget,
  catalogue: Pick<CoverageCatalogue, 'acceptsMeaning'>,
): CoverageMapping {
  assertTargetIdentity(map, target);
  const seen = new Set<string>();
  for (const binding of map.bindings) {
    const key = JSON.stringify([binding.topicId, binding.facetId]);
    if (seen.has(key)) throw new Error('CONTENT_COVERAGE_BINDING_INVALID');
    seen.add(key);
    assertLocators(binding, target);
  }
  return pastCoverageMapping(map, catalogue);
}

/**
 * The same view of the mapping of a Scroll in a format of the past (D-536). Its document is not read any more, so the mapping stands as it was
 * admitted against it: what people read in it keeps counting for their planets.
 */
export function pastCoverageMapping(
  map: CoverageMapping,
  catalogue: Pick<CoverageCatalogue, 'acceptsMeaning'>,
): CoverageMapping {
  return {
    ...map,
    bindings: map.bindings.filter((binding) =>
      catalogue.acceptsMeaning(binding.topicId, binding.facetId, binding.meaningSha256),
    ),
  };
}
