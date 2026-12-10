import { z } from 'zod';

/** What the connector reads of a twin Scroll's `scroll-provenance.v3`: its claims, in provenance order. */
export const ScrollProvenanceV3ClaimsSchema = z.looseObject({
  claims: z.array(z.looseObject({ claimId: z.string(), statement: z.string(), truthState: z.string() })).max(48),
});
