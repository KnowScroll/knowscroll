import { z } from '../zod.js';
import { LocalId, OpaqueId, Revision, Sha256Hex } from '../primitives.js';
import { SCROLL_SIZE } from '../scroll/document.js';

const Claim = z.strictObject({
  claimId: OpaqueId,
  statement: z.string().min(1).max(600),
  /** Verbatim passage of the source snapshot the claim rests on (checked by the research stage). */
  quote: z.string().min(1).max(1_200),
  sourceId: OpaqueId,
  truthState: z.enum([
    'documented',
    'synthesis',
    'interpretation',
    'disputed',
    'modelled',
    'counterfactual',
    'fictional',
  ]),
});

const Source = z.strictObject({
  sourceId: OpaqueId,
  title: z.string().min(1).max(300),
  url: z
    .string()
    .max(2_048)
    .regex(/^https:\/\/\S+$/u),
  snapshotSha256: Sha256Hex,
  retrievedAt: z.iso.datetime(),
});

/** One check that ran on the revision, and what it said. */
const CheckRecord = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9.-]{1,63}$/u),
  version: z.string().regex(/^[a-z][a-z0-9.-]{1,63}$/u),
  verdict: z.enum(['pass', 'fail', 'not-applicable']),
  reasonCodes: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/u)).max(64),
});

/** What one stored Scroll rests on: the passages, where they come from, which paragraph cites which, and how it was made. Never served. */
export const SCROLL_EVIDENCE_SCHEMA = 'scroll-provenance.v4';

/** The run that made a Scroll in steps: which version of each step ran, on which model, in which attempt. */
export const MakingRun = z.strictObject({
  runId: OpaqueId,
  steps: z
    .array(
      z.strictObject({
        version: z.string().regex(/^[a-z][a-z0-9.-]{1,63}$/u),
        model: z.string().min(1).max(80),
        attemptId: OpaqueId,
      }),
    )
    .min(1)
    .max(32),
});

const HowMade = z.discriminatedUnion('kind', [
  /** Made in this world: its attempts are in this world's ledger. */
  MakingRun.extend({ kind: z.literal('model') }),
  /** Made by models outside of this world and carried in by an operator: the file said so, and no ledger here can prove it. */
  MakingRun.extend({ kind: z.literal('carried') }),
  z.strictObject({ kind: z.literal('authored-editorial'), reference: OpaqueId }),
  z.strictObject({ kind: z.literal('fixture'), label: z.string().min(1).max(200) }),
]);

export const ScrollEvidence = z.strictObject({
  schemaVersion: z.literal(SCROLL_EVIDENCE_SCHEMA),
  assetId: OpaqueId,
  revision: Revision,
  /** The hash of the Scroll it belongs to. */
  documentSha256: Sha256Hex,
  /** Each the exact words of its source. */
  claims: z.array(Claim).min(1).max(64),
  sources: z.array(Source).min(1).max(24),
  /** A paragraph that only carries the reader on cites nothing and is not listed. */
  citations: z
    .array(z.strictObject({ partId: LocalId, claimIds: z.array(OpaqueId).min(1).max(8) }))
    .max(SCROLL_SIZE.paragraphs.max)
    .refine((entries) => new Set(entries.map((entry) => entry.partId)).size === entries.length, {
      message: 'citation_part_duplicate',
    }),
  checks: z.array(CheckRecord).max(32),
  production: HowMade,
});
export type ScrollEvidence = z.infer<typeof ScrollEvidence>;
