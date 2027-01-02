import { oc } from '@orpc/contract';
import { z } from 'zod';
import { KeepEntryRefSchema } from './keep.js';
import { CommandIdSchema, UuidSchema } from './ids.js';
import { RecordingGenerationSchema } from './recording.js';
import { directProblemResponses, problemError } from './problem-contract.js';

const Version = z.literal('keep-remove.v1');
const Scope = z.strictObject({
  accountId: UuidSchema,
  privacyEpoch: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
});

/** Removal names the actual Saved membership. An asset ID or Save receipt alone is insufficient. */
export const RemoveKeepEntrySchema = z
  .strictObject({
    version: Version,
    commandId: CommandIdSchema,
    entry: KeepEntryRefSchema,
    recordingGeneration: RecordingGenerationSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
  });

/** Historical acknowledgement only. It never asserts that this asset is currently absent:
 * a later Save may have created another membership, which replay must leave untouched. */
export const KeepRemovalAcceptanceSchema = z.strictObject({
  version: Version,
  scope: Scope,
  commandId: CommandIdSchema,
  recordedAt: z.iso.datetime(),
  replayed: z.boolean(),
  outcome: z.literal('accepted'),
  operation: z.literal('keep.entry.remove'),
  entry: KeepEntryRefSchema,
});

/** Static tokens only; no positions, counts, unknown key names or current membership identifiers. */
export const KeepRemovalProblemIssueSchema = z.strictObject({
  path: z
    .array(
      z.enum([
        'version',
        'commandId',
        'entry',
        'assetId',
        'assetRevision',
        'savedEntryId',
        'recordingGeneration',
        'unknown',
      ]),
    )
    .max(8),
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
const Issues = z.array(KeepRemovalProblemIssueSchema).max(32).optional();
const RemovalProblemCodes = [
  'INVALID_REQUEST',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'ORIGIN_NOT_ALLOWED',
  'UNIVERSE_UNAVAILABLE',
  'PRIVACY_EPOCH_CHANGED',
  'SCOPE_MISMATCH',
  'COMMAND_KEY_REUSED',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'UNPROCESSABLE_REQUEST',
  'SERVICE_UNAVAILABLE',
  'INTERNAL',
  'KEEP_ENTRY_UNAVAILABLE',
] as const;
type RemovalProblemCode = (typeof RemovalProblemCodes)[number];
const error = <C extends RemovalProblemCode>(code: C) => problemError(code, Issues);
const errors = {
  INVALID_REQUEST: error('INVALID_REQUEST'),
  UNAUTHENTICATED: error('UNAUTHENTICATED'),
  FORBIDDEN: error('FORBIDDEN'),
  ORIGIN_NOT_ALLOWED: error('ORIGIN_NOT_ALLOWED'),
  UNIVERSE_UNAVAILABLE: error('UNIVERSE_UNAVAILABLE'),
  PRIVACY_EPOCH_CHANGED: error('PRIVACY_EPOCH_CHANGED'),
  SCOPE_MISMATCH: error('SCOPE_MISMATCH'),
  COMMAND_KEY_REUSED: error('COMMAND_KEY_REUSED'),
  PAYLOAD_TOO_LARGE: error('PAYLOAD_TOO_LARGE'),
  UNSUPPORTED_MEDIA_TYPE: error('UNSUPPORTED_MEDIA_TYPE'),
  UNPROCESSABLE_REQUEST: error('UNPROCESSABLE_REQUEST'),
  SERVICE_UNAVAILABLE: error('SERVICE_UNAVAILABLE'),
  INTERNAL: error('INTERNAL'),
  KEEP_ENTRY_UNAVAILABLE: error('KEEP_ENTRY_UNAVAILABLE'),
};
export const KeepRemovalProblemSchema = z.union(Object.values(errors).map((entry) => entry.data));

const removalProblemResponses = directProblemResponses('Keep', RemovalProblemCodes);
/** Declaration only: a future adapter must authorize the current account/epoch before receipt
 * lookup, replay a matching immutable removal before testing the now-deleted membership, and
 * otherwise remove only the exact current Saved UUID/ref in one normal action transaction. */
export const removeKeepEntryContract = oc
  .route({
    method: 'POST',
    path: '/v1/experience/keep/remove',
    successStatus: 200,
    tags: ['keep'],
    spec: removalProblemResponses,
  })
  .errors(errors)
  .input(RemoveKeepEntrySchema)
  .output(KeepRemovalAcceptanceSchema);

export type RemoveKeepEntry = z.infer<typeof RemoveKeepEntrySchema>;
export type KeepRemovalAcceptance = z.infer<typeof KeepRemovalAcceptanceSchema>;
export type KeepRemovalProblem = z.infer<typeof KeepRemovalProblemSchema>;
