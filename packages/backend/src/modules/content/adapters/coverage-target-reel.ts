import { canonicalSha256 } from '@knowscroll/scroll-model';
import { z } from 'zod';
import { ReelDocumentSchema } from '@knowscroll/contracts';
import type { CoverageRef, CoverageTarget } from '../domain/coverage.js';
import { ReelProvenanceV2Schema, type ReelProvenanceV2 } from '../domain/cutroom-v2/provenance.js';
import {
  REEL_RECIPE_COVERAGE_RULE_V2,
  ReelCoverageProvenanceSchema,
  reelSegmentsOf,
  reelShotSegmentsOf,
  segmentIsSupported,
  shotSegmentIsSupported,
} from '../domain/reel-coverage.js';
import { ReadingFactsSchema } from './reading-facts-schema.js';

/** The stored rows a Reel's coverage target is read from. */
export interface StoredReelRevision {
  readonly document: unknown;
  readonly document_sha256: string;
  readonly explanation_unit_id: string;
  readonly provenance_kind: string;
  readonly provenance_version: string;
  readonly provenance: unknown;
  readonly reading_facts: unknown;
}

/** The twin Scroll revision the Reel's claims rest on, as stored. */
export interface StoredTwinRevision {
  readonly explanation_unit_id: string;
  readonly framing_kind: string | null;
  readonly provenance: unknown;
}

/** What the twin's provenance (`scroll-provenance.v1` or `.v2`, both of which list their claims) says of its claims. */
const TwinClaimsSchema = z.looseObject({
  claims: z.array(z.looseObject({ claimId: z.string(), truthState: z.string() })),
});

/** The truth states a claim may have for coverage to rest on it, as the Scroll rule accepts (D-033). */
const SUPPORTED_TRUTH_STATES: readonly string[] = ['documented', 'synthesis'];

/**
 * Whether every claim of the twin Scroll's provenance is documented or a synthesis. A Reel's claims are named locally
 * (`c1`) and rest on the twin revision as a whole, not on one claim of it, so which claims a segment depends on cannot
 * be told: a Reel is eligible only when nothing the twin says is an interpretation, disputed, modelled, counterfactual
 * or fictional. A twin whose provenance cannot be read supports nothing.
 */
export function twinClaimsSupported(provenance: unknown): boolean {
  const record = TwinClaimsSchema.safeParse(provenance);
  return record.success && record.data.claims.every((claim) => SUPPORTED_TRUTH_STATES.includes(claim.truthState));
}

/** The ids of the twin's claims that are documented or a synthesis: what a cutroom-v2 segment may cite, claim by claim (D-471). */
export function supportedTwinClaimIds(provenance: unknown): ReadonlySet<string> {
  const record = TwinClaimsSchema.safeParse(provenance);
  return new Set(
    record.success
      ? record.data.claims
          .filter((claim) => SUPPORTED_TRUTH_STATES.includes(claim.truthState))
          .map((claim) => claim.claimId)
      : [],
  );
}

const FACTUAL_FRAMING_SHA256 = canonicalSha256({ kind: 'factual' });

/**
 * The coverage target of a stored Reel revision (#674, slice 5.1): its segments, one for each narration
 * sentence of the approved script it was made from, each with the media window it is estimated to occupy and
 * whether every claim it cites rests on the twin Scroll. A Reel's framing is factual because it is a film of a
 * factual Scroll's claims, so its truth digest equals that of its twin and a Reel and its twin that bind one
 * facet are one support key with two references.
 *
 * `undefined` when the revision, its provenance, its facts and its twin do not agree, when it was not made from
 * an approved script (the Reels imported before scripts carried claims have no segments), when it is a fixture,
 * or when the twin is not a factual Scroll of the same explanation unit that a reader may be served now. A segment
 * is truth-supported only when the twin's claims are all documented or synthesis (`twinClaimsSupported`).
 */
export function coverageTargetOfReel(
  row: StoredReelRevision,
  twin: StoredTwinRevision | undefined,
  ref: CoverageRef,
): CoverageTarget | undefined {
  const v2 = ReelProvenanceV2Schema.safeParse(row.provenance);
  if (v2.success) return coverageTargetOfCutroomV2Reel(row, twin, ref, v2.data);
  const document = ReelDocumentSchema.safeParse(row.document);
  const provenance = ReelCoverageProvenanceSchema.safeParse(row.provenance);
  const facts = ReadingFactsSchema.safeParse(row.reading_facts);
  if (!document.success || !provenance.success || !facts.success || twin === undefined) return undefined;
  const record = provenance.data;
  if (
    document.data.fixture ||
    row.provenance_kind !== 'cutroom_import' ||
    record.schemaVersion !== row.provenance_version ||
    document.data.assetId !== ref.assetId ||
    document.data.revision !== ref.assetRevision ||
    facts.data.v !== 2 ||
    facts.data.reelDurationMs !== document.data.durationMs ||
    record.twin.explanationUnitId !== row.explanation_unit_id ||
    twin.explanation_unit_id !== row.explanation_unit_id ||
    twin.framing_kind !== 'factual'
  )
    return undefined;
  const twinSupported = twinClaimsSupported(twin.provenance);
  return {
    format: 'reel',
    documentSha256: row.document_sha256,
    provenanceSha256: canonicalSha256(row.provenance),
    explanationUnitId: row.explanation_unit_id,
    framing: 'factual',
    framingSha256: FACTUAL_FRAMING_SHA256,
    readingFactsVersion: 2,
    readingFactsSha256: canonicalSha256(facts.data),
    blocks: reelSegmentsOf(record.brief, document.data.durationMs).map((segment) => ({
      id: segment.id,
      type: 'segment',
      nested: false,
      truthSupported: twinSupported && segmentIsSupported(segment, record),
      span: [segment.startMs, segment.endMs] as const,
    })),
  };
}

/**
 * The coverage target of a Reel cutroom-v2 made (rule `reel-recipe-coverage.v2`, D-471): one segment for each shot, with the
 * shot's real times, each truth-supported when every claim it cites is a claim of the twin Scroll that is documented or a
 * synthesis (not a fact the engine derived). The twin is still the one a reader is served now, as for v1.
 *
 * A research Reel (D-465) yields a target that says so and has no segments: it rests on no twin claims and is never mapped.
 * `undefined` for a fixture, when the stored rows disagree, when the shots cannot tile the Reel, or when the twin is not a
 * factual Scroll of the Reel's unit.
 */
function coverageTargetOfCutroomV2Reel(
  row: StoredReelRevision,
  twin: StoredTwinRevision | undefined,
  ref: CoverageRef,
  record: ReelProvenanceV2,
): CoverageTarget | undefined {
  const document = ReelDocumentSchema.safeParse(row.document);
  const facts = ReadingFactsSchema.safeParse(row.reading_facts);
  if (!document.success || !facts.success) return undefined;
  if (
    document.data.fixture ||
    record.fixture ||
    record.testMaterial !== undefined ||
    row.provenance_kind !== 'cutroom_import' ||
    record.schemaVersion !== row.provenance_version ||
    document.data.assetId !== ref.assetId ||
    document.data.revision !== ref.assetRevision ||
    facts.data.v !== 2 ||
    facts.data.reelDurationMs !== document.data.durationMs
  )
    return undefined;
  const common = {
    format: 'reel',
    reelRule: REEL_RECIPE_COVERAGE_RULE_V2,
    documentSha256: row.document_sha256,
    provenanceSha256: canonicalSha256(row.provenance),
    explanationUnitId: row.explanation_unit_id,
    framing: 'factual',
    framingSha256: FACTUAL_FRAMING_SHA256,
    readingFactsVersion: 2,
    readingFactsSha256: canonicalSha256(facts.data),
  } as const;
  if (record.research) return { ...common, research: true, blocks: [] };
  if (
    twin === undefined ||
    record.twin === null ||
    record.twin.explanationUnitId !== row.explanation_unit_id ||
    twin.explanation_unit_id !== row.explanation_unit_id ||
    twin.framing_kind !== 'factual'
  )
    return undefined;
  const segments = reelShotSegmentsOf(record.result.shots, document.data.durationMs);
  if (segments === undefined) return undefined;
  const supported = supportedTwinClaimIds(twin.provenance);
  const derived = new Set(record.result.facts.filter((fact) => fact.source === 'derived').map((fact) => fact.id));
  return {
    ...common,
    blocks: segments.map((segment) => ({
      id: segment.id,
      type: 'segment',
      nested: false,
      truthSupported: shotSegmentIsSupported(segment, supported, derived),
      span: [segment.startMs, segment.endMs] as const,
    })),
  };
}
