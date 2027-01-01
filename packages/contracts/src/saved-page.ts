import { z } from 'zod';
import { KeepEntryRefSchema } from './keep.js';
import { UuidSchema } from './ids.js';
import { EncounterMetadataSchema } from './navigation.js';
import { directProblemResponses, problemError } from './problem-contract.js';

const Pagination = z.literal('saved-page.v1');
export const SavedPageFilterSchema = z.enum(['all', 'reel', 'scroll']);
/** Syntax only. Future adapters must authenticate AND keep the private envelope confidential.
 * No caller can derive an anchor, authority, expiry or snapshot from this opaque string. */
export const SavedPageCursorSchema = z.string().regex(/^ksp1_[A-Za-z0-9_-]{43,1024}$/);
export const SavedPageRequestSchema = z.strictObject({
  pagination: Pagination,
  filter: SavedPageFilterSchema,
  limit: z.string().regex(/^(?:[1-9]|[1-4][0-9]|50)$/),
  cursor: SavedPageCursorSchema.optional(),
});

/** Exact legacy shape, including unknown-field stripping and the interim ID-only adapter. */
export const LegacySavedItemSchema = z
  .object({
    assetId: KeepEntryRefSchema.shape.assetId,
    assetRevision: z.number().int().min(1),
    savedAt: z.iso.datetime(),
    metadata: EncounterMetadataSchema.optional(),
    availability: z.enum(['available', 'corrected', 'withdrawn']).optional(),
    currentAssetRevision: z.number().int().min(1).optional(),
  })
  .refine(
    (item) =>
      item.currentAssetRevision === undefined ||
      (item.availability === 'corrected' && item.currentAssetRevision !== item.assetRevision),
    'A current revision is only supplied for a correction to a different saved revision.',
  );

const Entry = {
  ...KeepEntryRefSchema.shape,
  savedAt: z.iso.datetime(),
  /** Actual saved asset kind, including unavailable rows; never infer it from a title. */
  kind: z.enum(['reel', 'scroll']),
};
export const SavedPageItemSchema = z
  .discriminatedUnion('availability', [
    z.strictObject({
      ...Entry,
      availability: z.literal('available'),
      metadata: EncounterMetadataSchema,
      currentAssetRevision: z.never().optional(),
    }),
    z.strictObject({
      ...Entry,
      availability: z.literal('corrected'),
      metadata: EncounterMetadataSchema,
      currentAssetRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    }),
    z.strictObject({
      ...Entry,
      availability: z.literal('withdrawn'),
      metadata: z.never().optional(),
      currentAssetRevision: z.never().optional(),
    }),
  ])
  .refine((item) => !item.metadata || item.metadata.kind === item.kind, 'Saved metadata must retain the actual kind.')
  .refine(
    (item) => item.availability !== 'corrected' || item.currentAssetRevision !== item.assetRevision,
    'A correction must identify a different current revision.',
  );

/** Live keyset read, NOT a retained membership/content/place snapshot. The personal revision is
 * only a catch-up watermark. Availability is current per page; Keep place remains a separate read. */
export const SavedPageResponseSchema = z
  .strictObject({
    pagination: Pagination,
    consistency: z.literal('live'),
    /** Exact initiating cursor echo; absent on the first page. Consumers compare before admission. */
    requestCursor: SavedPageCursorSchema.optional(),
    scope: z.strictObject({
      accountId: UuidSchema,
      privacyEpoch: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    }),
    filter: SavedPageFilterSchema,
    limit: z.number().int().min(1).max(50),
    revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    items: z.array(SavedPageItemSchema).max(50),
    continuation: z.discriminatedUnion('status', [
      z.strictObject({ status: z.literal('more'), cursor: SavedPageCursorSchema }),
      z.strictObject({ status: z.literal('end') }),
    ]),
  })
  .refine(
    (page) => page.continuation.status !== 'more' || page.continuation.cursor !== page.requestCursor,
    'A continuation cannot repeat the initiating cursor.',
  )
  .refine((page) => page.items.length <= page.limit, 'A page cannot exceed its requested limit.')
  .refine(
    (page) => page.items.every((item) => page.filter === 'all' || item.kind === page.filter),
    'A page must retain its selected filter.',
  )
  .refine(
    (page) =>
      new Set(page.items.map((item) => item.savedEntryId.toLowerCase())).size === page.items.length &&
      new Set(page.items.map((item) => item.assetId.toLowerCase())).size === page.items.length,
    'A page contains each current membership and asset at most once.',
  );

/** Static issue tokens only: no rejected cursor, private ID, anchor, key name or decoder error. */
export const SavedListProblemIssueSchema = z.strictObject({
  path: z.array(z.enum(['pagination', 'filter', 'limit', 'cursor', 'unknown'])).max(8),
  code: z.enum([
    'invalid_type',
    'invalid_value',
    'invalid_union',
    'too_small',
    'too_big',
    'invalid_format',
    'unrecognized_keys',
    'custom',
  ]),
});
const Codes = [
  'INVALID_REQUEST',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'ORIGIN_NOT_ALLOWED',
  'UNIVERSE_UNAVAILABLE',
  'PRIVACY_EPOCH_CHANGED',
  'SCOPE_MISMATCH',
  'SAVED_CURSOR_UNAVAILABLE',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'UNPROCESSABLE_REQUEST',
  'TOO_MANY_REQUESTS',
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
] as const;
type Code = (typeof Codes)[number];
const error = <C extends Code>(code: C) => problemError(code, z.array(SavedListProblemIssueSchema).max(32).optional());
export const savedListErrors = {
  INVALID_REQUEST: error('INVALID_REQUEST'),
  UNAUTHENTICATED: error('UNAUTHENTICATED'),
  FORBIDDEN: error('FORBIDDEN'),
  ORIGIN_NOT_ALLOWED: error('ORIGIN_NOT_ALLOWED'),
  UNIVERSE_UNAVAILABLE: error('UNIVERSE_UNAVAILABLE'),
  PRIVACY_EPOCH_CHANGED: error('PRIVACY_EPOCH_CHANGED'),
  SCOPE_MISMATCH: error('SCOPE_MISMATCH'),
  SAVED_CURSOR_UNAVAILABLE: error('SAVED_CURSOR_UNAVAILABLE'),
  PAYLOAD_TOO_LARGE: error('PAYLOAD_TOO_LARGE'),
  UNSUPPORTED_MEDIA_TYPE: error('UNSUPPORTED_MEDIA_TYPE'),
  UNPROCESSABLE_REQUEST: error('UNPROCESSABLE_REQUEST'),
  TOO_MANY_REQUESTS: error('TOO_MANY_REQUESTS'),
  INTERNAL: error('INTERNAL'),
  SERVICE_UNAVAILABLE: error('SERVICE_UNAVAILABLE'),
};
export const SavedListProblemSchema = z.union(Object.values(savedListErrors).map((entry) => entry.data));
/** Direct RFC9457 OpenAPI metadata only; this does not install an error/cache serializer. */
export const savedListProblemResponses = directProblemResponses('Saved list', Codes);

export type SavedPageRequest = z.infer<typeof SavedPageRequestSchema>;
export type SavedPageResponse = z.infer<typeof SavedPageResponseSchema>;
export type SavedListProblem = z.infer<typeof SavedListProblemSchema>;
