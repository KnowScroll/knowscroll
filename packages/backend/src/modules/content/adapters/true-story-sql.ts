import { sql } from 'kysely';

/**
 * SQL: the revision `r` with its provenance `p` is a true story that cites its passages, so a Reel may be made from its claims. Every
 * `scroll-document.v4` is one; a document v3 says it in its framing.
 */
export const isTrueStory = () => sql`(
  (r.document_version = 'scroll-document.v4' and p.provenance_version = 'scroll-provenance.v4')
  or (r.document_version = 'scroll-document.v3' and p.provenance_version = 'scroll-provenance.v3'
    and r.document->'framing'->>'kind' = 'factual'))`;
