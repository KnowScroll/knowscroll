import { canonicalSha256, readScroll } from '@knowscroll/scroll-model';
import { ScrollEvidence } from '@knowscroll/scroll-model/internal';
import type { CoverageRef, CoverageTarget } from '../domain/coverage.js';
import { paragraphFactsOf } from './paragraph-facts.js';

/** The stored rows a coverage target is derived from. */
export interface StoredRevision {
  readonly document: unknown;
  readonly document_sha256: string;
  readonly explanation_unit_id: string;
  readonly provenance_kind: string;
  readonly provenance_version: string;
  readonly provenance: unknown;
}

/** Which production records go with which stored provenance kind: a person's authored Scroll, or a model's, made here or carried in. */
const LINEAGE: Readonly<Record<string, readonly string[]>> = {
  authored_editorial: ['authored-editorial'],
  generated: ['model', 'carried'],
};
const SUPPORTED: readonly string[] = ['documented', 'synthesis'];

/** Every `scroll-document.v4` is a true story. It is the framing a factual v3 has, so a Scroll and the Reel made from it stay one truth. */
const FACTUAL = { kind: 'factual' } as const;

/**
 * The coverage target of a stored `scroll-document.v4`: its paragraphs, each supported when it cites at least one passage and every passage
 * it cites is documented or a synthesis. `undefined` when the revision, its evidence and its lineage do not agree.
 */
export function coverageTargetOfParagraphs(row: StoredRevision, ref: CoverageRef): CoverageTarget | undefined {
  const read = readScroll(row.document);
  const evidence = ScrollEvidence.safeParse(row.provenance);
  if (read.kind !== 'valid' || !evidence.success) return undefined;
  const { scroll } = read;
  const record = evidence.data;
  if (
    LINEAGE[row.provenance_kind]?.includes(record.production.kind) !== true ||
    record.schemaVersion !== row.provenance_version ||
    scroll.assetId !== ref.assetId ||
    scroll.revision !== ref.assetRevision ||
    scroll.integrity.sha256 !== row.document_sha256 ||
    scroll.explanationUnitId !== row.explanation_unit_id ||
    record.assetId !== ref.assetId ||
    record.revision !== ref.assetRevision ||
    record.documentSha256 !== scroll.integrity.sha256
  )
    return undefined;
  const facts = paragraphFactsOf(scroll);
  const truth = new Map(record.claims.map((claim) => [claim.claimId, claim.truthState]));
  const cited = new Map(record.citations.map((entry) => [entry.partId, entry.claimIds]));
  return {
    documentSha256: scroll.integrity.sha256,
    provenanceSha256: canonicalSha256(record),
    explanationUnitId: scroll.explanationUnitId,
    framing: FACTUAL.kind,
    framingSha256: canonicalSha256(FACTUAL),
    readingFactsVersion: facts.v,
    readingFactsSha256: canonicalSha256(facts),
    blocks: facts.blocks.map(({ id, type }) => {
      const claimIds = cited.get(id) ?? [];
      return {
        id,
        type,
        nested: false,
        truthSupported:
          claimIds.length > 0 && claimIds.every((claimId) => SUPPORTED.includes(truth.get(claimId) ?? 'unknown')),
      };
    }),
  };
}
