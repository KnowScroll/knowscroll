import { z } from './zod.js';

/** The most block names a client may send. Its keys are counted before the schema looks at any of them. */
const BLOCK_NAMES = 64;

/**
 * What a client can open: the names of the document formats it reads, and how new the pictures in them may be. An installed app from before the one format also says which
 * blocks and pictures of the older ones it can draw. That is accepted, so the app is never refused for it, and read by nobody.
 */
export const ClientCapabilities = z.strictObject({
  documentSchemas: z.array(z.string().min(1).max(40)).min(1).max(8),
  /** The edition of the catalogue it draws pictures from (`stage/edition.ts`). An app that names none can draw no Scroll. */
  catalogue: z.number().int().min(1).max(10_000).optional(),
  pictureKinds: z.array(z.string().min(1).max(32)).max(32).optional(),
  blocks: z
    .record(z.string().regex(/^[a-z][a-z-]{1,31}$/), z.array(z.number().int().min(1).max(99)).min(1).max(8))
    .refine((blocks) => Object.keys(blocks).length <= BLOCK_NAMES, { message: 'schema_too_big' }),
  livePictures: z.literal(1).optional(),
});
export type ClientCapabilities = z.infer<typeof ClientCapabilities>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads what a client sent, or nothing. A hostile value with hundreds of thousands of keys costs one `Object.keys`. */
export function parseCapabilities(input: unknown): ClientCapabilities | undefined {
  if (isRecord(input) && isRecord(input['blocks']) && Object.keys(input['blocks']).length > BLOCK_NAMES)
    return undefined;
  return ClientCapabilities.safeParse(input).data;
}
