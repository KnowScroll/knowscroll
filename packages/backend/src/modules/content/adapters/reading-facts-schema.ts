import { z } from 'zod';
import type { ReadingFacts } from '../domain/reading-facts.js';

const unit = { id: z.string(), type: z.string().min(1).max(40) };

/**
 * Validates stored derived facts at content's adapter boundary. The facts of a Scroll in a format of the past are read here as they were
 * stored: its document is not read any more, but what a person read in it was counted by them (D-536).
 */
export const ReadingFactsSchema = z.object({
  v: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  reelDurationMs: z.number().int().min(20000).max(120000).optional(),
  measuresVersion: z.string().regex(/^[a-z][a-z0-9.-]{1,39}$/),
  totalWeight: z.number().int().min(0),
  estimatedReadingMs: z.number().int().min(0),
  blocks: z
    .array(
      z.object({
        ...unit,
        weight: z.number().int().min(0),
        seen: z
          .strictObject({ kind: z.literal('visible'), minVisibleMs: z.number().int().min(500).max(120_000) })
          .optional(),
      }),
    )
    .max(2_000),
  nested: z.array(z.object({ ...unit, owner: z.string() })).max(2_000),
}) satisfies z.ZodType<ReadingFacts>;
