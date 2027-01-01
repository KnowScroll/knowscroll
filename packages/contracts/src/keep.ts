import { oc } from '@orpc/contract';
import { z } from 'zod';
import { LocalId } from './content.js';
import { AssetIdSchema, CommandIdSchema, UuidSchema } from './ids.js';
import { directProblemResponses, problemError } from './problem-contract.js';

const Version = z.literal('keep-place.v1');
const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const Scope = z.strictObject({ accountId: UuidSchema, privacyEpoch: Revision });

export const KeepAssetRefSchema = z.strictObject({ assetId: AssetIdSchema, assetRevision: Revision });
/** Minted per Saved membership; Unsave/resave replaces this private identity. Never derive it from a Save receipt. */
export const KeepEntryRefSchema = KeepAssetRefSchema.extend({ savedEntryId: UuidSchema });

/** Representation bound only. Fractions are preserved. The consumer clamps against the actual
 * immutable media duration, or the actual measured top-level Scroll block after layout. */
const PositionValue = z.number().min(0).max(Number.MAX_SAFE_INTEGER);
export const KeepPositionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('reel'), positionMs: PositionValue }),
  z.strictObject({ kind: z.literal('scroll'), blockId: LocalId, offsetWithinBlock: PositionValue }),
]);
export const ReadKeepEntrySchema = z.strictObject({ version: Version, target: KeepAssetRefSchema });
const Snapshot = { version: Version, scope: Scope, target: KeepAssetRefSchema };
const Place = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('none'), placeRevision: z.literal(0) }),
  z.strictObject({ status: z.literal('set'), placeRevision: Revision, position: KeepPositionSchema }),
]);
export const KeepEntrySnapshotSchema = z
  .discriminatedUnion('status', [
    z.strictObject({ ...Snapshot, status: z.literal('not_saved') }),
    z.strictObject({ ...Snapshot, status: z.literal('saved_unavailable'), entry: KeepEntryRefSchema }),
    z.strictObject({ ...Snapshot, status: z.literal('available'), entry: KeepEntryRefSchema, place: Place }),
  ])
  .refine(
    (s) =>
      s.status === 'not_saved' ||
      (s.entry.assetId === s.target.assetId && s.entry.assetRevision === s.target.assetRevision),
  );

export const SetKeepPlaceSchema = z.strictObject({
  version: Version,
  commandId: CommandIdSchema,
  entry: KeepEntryRefSchema,
  expectedPlaceRevision: Counter,
  position: KeepPositionSchema,
});
/** Immutable acceptance, not current content access or current place. Recheck current scope,
 * exact membership/ref and eligibility before replay; replay precedes testing the old CAS value. */
export const KeepPlaceAcceptanceSchema = z
  .strictObject({
    version: Version,
    scope: Scope,
    commandId: CommandIdSchema,
    recordedAt: z.iso.datetime(),
    replayed: z.boolean(),
    outcome: z.literal('accepted'),
    operation: z.literal('keep.place.set'),
    entry: KeepEntryRefSchema,
    basePlaceRevision: Counter,
    acceptedPlaceRevision: Revision,
  })
  .refine((r) => r.basePlaceRevision < Number.MAX_SAFE_INTEGER && r.acceptedPlaceRevision === r.basePlaceRevision + 1);

/** Static schema-owned tokens only: never copy an unknown/rejected property name or value.
 * Inputs have no arrays, so numeric path segments have no authorised meaning. */
export const KeepProblemIssueSchema = z.strictObject({
  path: z
    .array(
      z.enum([
        'version',
        'target',
        'assetId',
        'assetRevision',
        'commandId',
        'entry',
        'savedEntryId',
        'expectedPlaceRevision',
        'position',
        'kind',
        'positionMs',
        'blockId',
        'offsetWithinBlock',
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
const Issues = z.array(KeepProblemIssueSchema).max(32).optional();
const KeepProblemCodes = [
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
  'KEEP_PLACE_REVISION_STALE',
  'KEEP_PLACE_COUNTER_EXHAUSTED',
] as const;
type KeepProblemCode = (typeof KeepProblemCodes)[number];
const error = <C extends KeepProblemCode>(code: C) => problemError(code, Issues);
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
  KEEP_PLACE_REVISION_STALE: {
    ...error('KEEP_PLACE_REVISION_STALE'),
    data: error('KEEP_PLACE_REVISION_STALE').data.extend({ currentPlaceRevision: Counter }),
  },
  KEEP_PLACE_COUNTER_EXHAUSTED: error('KEEP_PLACE_COUNTER_EXHAUSTED'),
};
export const KeepPlaceProblemSchema = z.union(Object.values(errors).map((entry) => entry.data));

const keepProblemResponses = directProblemResponses('Keep', KeepProblemCodes);
const route = { method: 'POST', successStatus: 200, tags: ['keep'], spec: keepProblemResponses } as const;
export const keepContract = {
  read: oc
    .route({ ...route, path: '/v1/experience/keep/read' })
    .errors(errors)
    .input(ReadKeepEntrySchema)
    .output(KeepEntrySnapshotSchema),
  setPlace: oc
    .route({ ...route, path: '/v1/experience/keep/place' })
    .errors(errors)
    .input(SetKeepPlaceSchema)
    .output(KeepPlaceAcceptanceSchema),
};

export type KeepAssetRef = z.infer<typeof KeepAssetRefSchema>;
export type KeepEntryRef = z.infer<typeof KeepEntryRefSchema>;
export type KeepPosition = z.infer<typeof KeepPositionSchema>;
export type ReadKeepEntry = z.infer<typeof ReadKeepEntrySchema>;
export type KeepEntrySnapshot = z.infer<typeof KeepEntrySnapshotSchema>;
export type SetKeepPlace = z.infer<typeof SetKeepPlaceSchema>;
export type KeepPlaceAcceptance = z.infer<typeof KeepPlaceAcceptanceSchema>;
export type KeepPlaceProblem = z.infer<typeof KeepPlaceProblemSchema>;
