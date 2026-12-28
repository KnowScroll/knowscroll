import { z } from 'zod';

/** What the connector reads of a twin Scroll's stored evidence: its claims, in provenance order. A `scroll-provenance.v4` has the most, 64. */
export const TwinClaimsSchema = z.looseObject({
  claims: z.array(z.looseObject({ claimId: z.string(), statement: z.string(), truthState: z.string() })).max(64),
});
