import { z } from 'zod';

/** The result contract of a cutroom-v2 job (KnowScroll/cutroom-v2#93). */
export const CUTROOM_V2_RESULT_CONTRACT = 'cutroom-v2.reel-result.v1' as const;

/** The schema version of the provenance stored with a Reel made by cutroom-v2 (#906, D-471). */
export const REEL_PROVENANCE_V2 = 'reel-provenance.v2' as const;

/** A fact of the result: a supplied fact comes back with its source, one the engine added has source `derived`. */
export const CutroomV2FactSchema = z.looseObject({
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(600),
  source: z.string().min(1).max(400),
});

/** One shot of the cut: real times in seconds on the film, the fact ids it cites and its spoken lines. */
export const CutroomV2ShotSchema = z.looseObject({
  n: z.number().int().positive(),
  start_s: z.number().finite().nonnegative(),
  end_s: z.number().finite().nonnegative(),
  facts: z.array(z.string().min(1).max(80)).max(60),
  lines: z
    .array(
      z.looseObject({
        who: z.string(),
        text: z.string(),
        start_s: z.number().finite(),
        end_s: z.number().finite(),
      }),
    )
    .max(200),
});
export type CutroomV2Shot = z.infer<typeof CutroomV2ShotSchema>;

/**
 * What KnowScroll stores about a Reel that cutroom-v2 made (`reel-provenance.v2`, design section 4). It sits beside
 * `reel-provenance.v1` and replaces nothing: v1 Reels keep their script and their estimated segment windows.
 * The engine's own statement of its work is kept as it came (`witness`): it is attested by the engine, not by anyone independent.
 */
export const ReelProvenanceV2Schema = z.looseObject({
  schemaVersion: z.literal(REEL_PROVENANCE_V2),
  kind: z.literal('cutroom_import'),
  engine: z.literal('cutroom-v2'),
  contract: z.literal(CUTROOM_V2_RESULT_CONTRACT),
  jobId: z.string().min(1).max(128),
  requestId: z.string().min(1).max(128),
  attemptId: z.uuid(),
  orderId: z.uuid(),
  recipe: z.string().min(1).max(80),
  /** The Scroll the Reel is the twin of. `null` only for a test cut adopted with no Scroll (D-467): it is a fixture and is never mapped. */
  twin: z
    .strictObject({
      assetId: z.uuid(),
      assetRevision: z.number().int().positive(),
      explanationUnitId: z.string().min(1).max(160),
    })
    .nullable(),
  research: z.boolean(),
  suppliedFacts: z.array(z.strictObject({ id: z.string().min(1).max(80), text: z.string().min(1).max(600) })).max(60),
  result: z.looseObject({
    facts: z.array(CutroomV2FactSchema).max(120),
    shots: z.array(CutroomV2ShotSchema).min(1).max(200),
    review: z.unknown(),
    credits: z.unknown(),
    template: z.string().nullish(),
    voice_model: z.string().nullish(),
    selected_cut: z.union([z.string(), z.number()]).nullish(),
    approved: z.boolean(),
    cost_usd: z.number().nonnegative().nullish(),
  }),
  mediaSha256: z.string().regex(/^[0-9a-f]{64}$/),
  probe: z.looseObject({ durationMs: z.number().int().positive() }),
  witness: z.literal('engine-attested, not independent'),
  fixture: z.boolean(),
  testMaterial: z
    .strictObject({ source: z.literal('cutroom-v2 var/runs'), run: z.string(), cut: z.union([z.string(), z.number()]) })
    .optional(),
});
export type ReelProvenanceV2 = z.infer<typeof ReelProvenanceV2Schema>;

/** The twin a stored Reel names, whichever provenance version it has. `undefined` for a record that names none. */
export const ReelTwinOfProvenanceSchema = z.looseObject({
  schemaVersion: z.enum(['reel-provenance.v1', REEL_PROVENANCE_V2]),
  twin: z.strictObject({
    assetId: z.uuid(),
    assetRevision: z.number().int().positive(),
    explanationUnitId: z.string().min(1).max(160),
  }),
});
