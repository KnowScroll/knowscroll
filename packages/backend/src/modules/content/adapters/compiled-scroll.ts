import type { ScrollParts } from '@knowscroll/scroll-model';
import { checkScroll, sealScroll } from '@knowscroll/scroll-model/admission';
import { SCROLL_EVIDENCE_SCHEMA, ScrollEvidence } from '@knowscroll/scroll-model/internal';
import type { CompileOutcome } from '../application/ports.js';
import { paragraphFactsOf } from './paragraph-facts.js';

/** What a Scroll rests on, before its document is sealed: everything of the evidence but the names of the document. */
export type EvidenceParts = Omit<ScrollEvidence, 'schemaVersion' | 'assetId' | 'revision' | 'documentSha256'>;

type Bytes = Readonly<Record<string, unknown>>;
const asStored = (value: unknown): Bytes => JSON.parse(JSON.stringify(value)) as Bytes;

const refused = (stage: string, code: string, path: string): CompileOutcome => ({
  kind: 'refused',
  stage,
  issues: [{ code, path }],
});

/**
 * A `scroll-document.v4` and its evidence as admission stores them: sealed, checked as the exact bytes that will be stored, with the reading
 * facts counted from it. Every citation must name a paragraph of the Scroll and a passage of the evidence. Pure.
 */
export function compileScroll(parts: ScrollParts, rests: EvidenceParts): CompileOutcome {
  const document = asStored(sealScroll(parts));
  const checked = checkScroll(document);
  if (checked.kind === 'invalid')
    return {
      kind: 'refused',
      stage: 'document',
      issues: checked.faults.slice(0, 32).map((fault) => ({ code: 'scroll_invalid', path: fault.at })),
    };
  const { scroll } = checked;
  const evidence = ScrollEvidence.safeParse({
    ...rests,
    schemaVersion: SCROLL_EVIDENCE_SCHEMA,
    assetId: scroll.assetId,
    revision: scroll.revision,
    documentSha256: scroll.integrity.sha256,
  });
  if (!evidence.success) return refused('evidence', 'evidence_invalid', '$');
  const astray = strayCitation(scroll.paragraphs, evidence.data);
  if (astray !== undefined) return refused('evidence', astray.code, astray.path);
  return {
    kind: 'compiled',
    document,
    provenance: asStored(evidence.data),
    documentVersion: scroll.schemaVersion,
    provenanceVersion: evidence.data.schemaVersion,
    documentSha256: scroll.integrity.sha256,
    explanationUnitId: scroll.explanationUnitId,
    language: scroll.language,
    title: scroll.title,
    readingFacts: paragraphFactsOf(scroll),
  };
}

function strayCitation(paragraphs: readonly { readonly id: string }[], evidence: ScrollEvidence) {
  const parts = new Set(paragraphs.map((paragraph) => paragraph.id));
  const claims = new Set(evidence.claims.map((claim) => claim.claimId));
  for (const [index, citation] of evidence.citations.entries()) {
    if (!parts.has(citation.partId))
      return { code: 'citation_part_unknown', path: `citations.${String(index)}.partId` };
    if (citation.claimIds.some((claimId) => !claims.has(claimId)))
      return { code: 'citation_claim_unknown', path: `citations.${String(index)}.claimIds` };
  }
  return undefined;
}
