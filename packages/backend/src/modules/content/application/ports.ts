import type { AssetKind, ProvenanceKind } from '../domain/provenance.js';
import type { ReadingFacts } from '../domain/reading-facts.js';

/** JSON the inventory stores as a document or provenance; opaque to the application layer. */
export type JsonObject = { readonly [key: string]: unknown };

declare const admissionBrand: unique symbol;

/**
 * The capability of one open admission transaction: the asset locked, the revision, its provenance
 * and the asset's current revision are written together or not at all. Only the adapter creates
 * it. Admission holds no personal root: content is shared, not personal.
 */
export interface AdmissionTx {
  readonly [admissionBrand]: true;
}

/** An asset as admission finds it under its lock. */
export type LockedAsset =
  | { readonly kind: 'absent' }
  | {
      readonly kind: 'present';
      readonly assetKind: AssetKind;
      /** `held`: no revision of the asset has been served yet, because its first revision is held by the review gate (D-138). */
      readonly status: 'admitted' | 'held' | 'withdrawn';
      /** The asset's current revision (>= 1): the one served. A held revision is never it. */
      readonly revision: number;
      /** The highest stored revision, held or rejected ones included; the next revision is this plus one. */
      readonly latestRevision: number;
      /** `integrity.sha256` of the current revision's document, when it has a stored revision. */
      readonly documentSha256: string | undefined;
    };

/** A reason a document could not be admitted, as a stable code and a path; never the text. */
export interface AdmissionIssue {
  readonly code: string;
  readonly path: string;
  /**
   * Set only on a `copied_passage` or an `authoring_number_not_in_evidence` finding of the document v3 writer (D-441, D-444): for a copy the
   * part that copies and the research's own words that it copies; for a figure the part, the figure as written and where the research
   * has it. Cut from the research text and the figure, never from other words the model wrote. It goes to the writer's repair notes,
   * never to a stored record.
   */
  readonly detail?: string;
}

/** The result of compiling a document at a given revision number. Pure and deterministic. */
export type CompileOutcome =
  | {
      readonly kind: 'compiled';
      /** The consumer document exactly as admission accepted it. */
      readonly document: JsonObject;
      /** The internal provenance: claims, sources, bindings, checks and the production record. */
      readonly provenance: JsonObject;
      readonly documentVersion: string;
      readonly provenanceVersion: string;
      /** `integrity.sha256` of the document. */
      readonly documentSha256: string;
      readonly explanationUnitId: string;
      readonly language: string;
      readonly title: string;
      readonly readingFacts: ReadingFacts;
    }
  | { readonly kind: 'refused'; readonly stage: string; readonly issues: readonly AdmissionIssue[] };

/** One admitted revision to store, with the asset's new current revision. */
export interface AdmittedRevision {
  readonly assetId: string;
  readonly revision: number;
  readonly provenanceKind: ProvenanceKind;
  readonly compiled: Extract<CompileOutcome, { kind: 'compiled' }>;
  /** True when the asset row does not exist yet (the first revision creates it). */
  readonly createsAsset: boolean;
  /**
   * True when the review gate holds the revision (D-138): it is stored with its provenance, but the
   * asset's current revision is not advanced to it, and a new asset stays `held`, until an operator
   * releases it.
   */
  readonly held?: boolean;
}
