import { z } from 'zod';
import { CUTROOM_V2_RESULT_CONTRACT, CutroomV2FactSchema, CutroomV2ShotSchema } from './provenance.js';

/**
 * What `GET /reels/<id>/result` of cutroom-v2 answers once a job has finished (contract `cutroom-v2.reel-result.v1`,
 * KnowScroll/cutroom-v2 `docs/contract.md`). Fields cutroom-v2 adds later do not break it (the contract only versions removals and
 * changes of meaning), so unknown fields are kept and ignored. A result that does not parse is `result_unreadable`.
 */
export const CutroomV2ResultSchema = z.looseObject({
  contract: z.literal(CUTROOM_V2_RESULT_CONTRACT),
  id: z.string().min(1).max(128),
  request_id: z.string().max(128).nullable(),
  status: z.enum(['done', 'failed']),
  approved: z.boolean(),
  selected_cut: z.number().int().positive(),
  template: z.string(),
  voice_model: z.string(),
  cost_usd: z.number().nonnegative().max(100_000),
  film_s: z.number().finite().nonnegative(),
  mp4: z.looseObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    bytes: z.number().int().positive(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.number().positive(),
    audio_hz: z.number().int().positive(),
    channels: z.number().int().positive(),
    duration_s: z.number().finite().nonnegative(),
  }),
  title: z.string(),
  question: z.string(),
  answer: z.string(),
  facts: z.array(CutroomV2FactSchema).max(120),
  shots: z.array(CutroomV2ShotSchema).min(1).max(200),
  credits: z.string(),
  review: z.looseObject({ summary: z.string(), scores: z.record(z.string(), z.number()) }).nullable(),
  blocking_fails: z.array(z.string()),
});
export type CutroomV2Result = z.infer<typeof CutroomV2ResultSchema>;

/** The job as `GET /reels/<id>` and `GET /reels/by-request/<rid>` answer it: only what the connector reads. */
export const CutroomV2JobSchema = z.looseObject({
  id: z.string().min(1).max(128),
  status: z.enum(['queued', 'running', 'done', 'failed']),
  stage: z.string().nullish(),
});
export type CutroomV2Job = z.infer<typeof CutroomV2JobSchema>;
