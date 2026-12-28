import { oc } from '@orpc/contract';
import { PICTURE_STYLE_IDS, PictureFrame, SCROLL_SIZE, StageFrame } from '@knowscroll/scroll-model';
import { Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { ClientCapabilities } from './content.js';
import { AssetIdSchema, CommandIdSchema, UuidSchema } from './ids.js';
import { RecordingGenerationSchema } from './recording.js';

const Revision = z.number().int().min(1);
const IntentRevision = z.number().int().min(0);
const Format = z.enum(['reel', 'scroll']);
const OpaqueContentId = z.string().min(1).max(160);

/** Public, consumer-facing content only. No producer, source, score or model fields belong here. */
export const EncounterMetadataSchema = z.strictObject({
  kind: Format,
  title: z.string().min(1).max(240),
  summary: z.string().max(2000),
  language: z.string().min(1).max(35),
});

/**
 * An admitted relationship, never a claim inferred by the client. Only series steps carry Part
 * labels. A format sibling shares explanation identity; a related move is another explanation.
 * Series identity is opaque (the existing Scroll DSL uses opaque content IDs, not UUIDs).
 */
const SeriesPositionSchema = z.strictObject({
  seriesId: OpaqueContentId,
  seriesRevision: Revision,
  part: z.number().int().min(1).max(99),
});
const SeriesStepRelationSchema = SeriesPositionSchema.extend({ kind: z.literal('series_step') });
const RelatedMoveRelationSchema = z.strictObject({
  kind: z.literal('related_move'),
  label: z.string().min(1).max(160),
});

export const EncounterRelationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('discovery') }),
  SeriesStepRelationSchema,
  RelatedMoveRelationSchema,
  z.strictObject({ kind: z.literal('format_variant') }),
  z.strictObject({ kind: z.literal('return') }),
]);

/**
 * Existing inventory and an already-committed request are different states. `pending` may only
 * describe real durable supply work; navigation never creates a missing variant or a fake offer.
 * An absent sibling with no such request is `unavailable` until the content-request owner acts.
 */
export const FormatVariantSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ready'), kind: Format, assetId: AssetIdSchema, assetRevision: Revision }),
  z.strictObject({ status: z.literal('pending'), kind: Format, requestId: UuidSchema }),
  z.strictObject({ status: z.literal('unavailable'), kind: Format }),
]);

/**
 * The capability a client declares in `capabilities.documentSchemas` when it can draw a Scroll offer as
 * a cover. A session that does not declare it is sent offers without one, exactly as before.
 */
export const OFFER_COVER_SCHEMA = 'offer-cover.v1';

/**
 * The cover a client declares when it can also draw the figure of a document v3 Scroll, a picture in one state.
 * It is `offer-cover.v1` whose `figure` may be a {@link PictureFrame} as well as a stage frame. A session that
 * declares both is sent v2; a session that declares only v1 is sent v1, which never carries a picture.
 */
export const OFFER_COVER_V2_SCHEMA = 'offer-cover.v2';

/** The cover of a `scroll-document.v4` Scroll. A client that declares it also declares that document, or it could not open what it covers. */
export const OFFER_COVER_V3_SCHEMA = 'offer-cover.v3';

/**
 * The cover of a Scroll written before `scroll-document.v4`, taken from the offered revision's own document. The
 * title is the offer's `metadata.title` and the dek its `metadata.summary` (for a Scroll, discovery
 * stores the document's dek as the summary), so neither is repeated here. `readStops` (the paragraphs
 * of a v2 essay, the beats of a v3 one) and `figure` (a v2's first stage state, or a v3's first picture) exist only
 * for a Scroll that has them. Consumer-facing words and numbers only, like the rest of the offer.
 *
 * `version` names what the client declared: under `offer-cover.v1` the figure is a stage frame; under
 * `offer-cover.v2` it may also be a {@link PictureFrame}. The schema is one object and the figure's union is flat,
 * so a response that holds an offer stays as shallow as it can for its OpenAPI description.
 *
 * `pictureStyle` is the style the Scroll's pictures are drawn in (D-455: its primary topic's), sent only with a picture
 * frame, so the cover draws its picture as the opened Scroll does (#895). An older client ignores it.
 */
export const OlderOfferCoverSchema = z
  .strictObject({
    version: z.enum([OFFER_COVER_SCHEMA, OFFER_COVER_V2_SCHEMA]),
    kicker: z.string().min(1).max(40),
    readingMinutes: z.number().min(0.1).max(240),
    readStops: z.number().int().min(1).max(64).optional(),
    figure: z.union([StageFrame, PictureFrame]).optional(),
    pictureStyle: z.enum(PICTURE_STYLE_IDS).optional(),
  })
  .refine((cover) => cover.version === OFFER_COVER_V2_SCHEMA || cover.figure === undefined || 'kit' in cover.figure, {
    message: 'A picture frame needs offer-cover.v2.',
    path: ['figure'],
  })
  .refine((cover) => cover.pictureStyle === undefined || (cover.figure !== undefined && !('kit' in cover.figure)), {
    message: 'A picture style needs a picture frame.',
    path: ['pictureStyle'],
  });

/**
 * The cover of a `scroll-document.v4` Scroll: its first picture, how long it takes to read and how many paragraphs it has. The title is
 * the offer's `metadata.title` and the line under it `metadata.summary`. `picture` is a whole `Staging` with one stage of one beat, so
 * a client draws it with the code that draws the opened Scroll.
 */
const scrollCoverFields = {
  readingMinutes: z.number().min(0.1).max(240),
  paragraphs: z.number().int().min(1).max(SCROLL_SIZE.paragraphs.max),
  picture: Staging,
};
const PartNumber = z.number().int().min(1).max(99);

/**
 * The cover of another Part of the series an offered Scroll belongs to, whole: it has no offer of its own, so its title and the line under
 * it are here. Looking at it is not opening it. To open it, {@link OpenPartRequestSchema} names it and the offer it was shown with.
 */
export const PartCoverSchema = z.strictObject({
  part: PartNumber,
  assetId: AssetIdSchema,
  assetRevision: Revision,
  title: z.string().min(1).max(240),
  dek: z.string().max(2000),
  ...scrollCoverFields,
});
export type PartCover = z.infer<typeof PartCoverSchema>;

/**
 * `parts` is there only for a Scroll of a series that has another Part to show: which Part this one is, how many the series has, and the
 * covers of the others in their order. A Part the person cannot be given (hidden, or in a format the app does not read) is left out, so
 * the numbers may have a gap; the reader goes to the nearest one there is.
 */
export const ScrollCoverSchema = z.strictObject({
  version: z.literal(OFFER_COVER_V3_SCHEMA),
  ...scrollCoverFields,
  parts: z
    .strictObject({ part: PartNumber, total: PartNumber, others: z.array(PartCoverSchema).min(1).max(8) })
    .optional(),
});
export type ScrollCover = z.infer<typeof ScrollCoverSchema>;

/** What a Scroll offer shows before it is opened. Its `version` says which of the two it is. */
export const OfferCoverSchema = z.union([ScrollCoverSchema, OlderOfferCoverSchema]);

/** Every cover version, the newest first. */
const OFFER_COVER_SCHEMAS = [OFFER_COVER_V3_SCHEMA, OFFER_COVER_V2_SCHEMA, OFFER_COVER_SCHEMA] as const;
export type OfferCoverVersion = (typeof OFFER_COVER_SCHEMAS)[number];

/**
 * The cover versions a client's declared `documentSchemas` name, the newest first; empty when it names none (then its offers carry no
 * cover). Which one an offer carries depends on its document: a v4 Scroll has only `offer-cover.v3`, an older one never has it.
 */
export function declaredCoverSchemas(documentSchemas: readonly string[]): readonly OfferCoverVersion[] {
  return OFFER_COVER_SCHEMAS.filter((version) => documentSchemas.includes(version));
}

/**
 * A prepared offer is not an exposure and grants no rendering/evidence authority. Activation must
 * recheck its owner/epoch, session intent, expiry, immutable revision and current asset eligibility
 * independently. Buffered offers are not observations. Decision IDs are opaque ops correlation.
 * A Scroll offer carries a `cover` only for a session that declared a cover version its document can make.
 */
export const EncounterOfferSchema = z.strictObject({
  offerId: UuidSchema,
  decisionId: UuidSchema,
  assetId: AssetIdSchema,
  assetRevision: Revision,
  explanationUnitId: OpaqueContentId,
  metadata: EncounterMetadataSchema,
  cover: OfferCoverSchema.optional(),
  relation: EncounterRelationSchema,
  variants: z
    .array(FormatVariantSchema)
    .max(2)
    .refine(
      (variants) => new Set(variants.map((variant) => variant.kind)).size === variants.length,
      'One availability state per format.',
    ),
});

/** A Composer session, distinct from an authentication session; both revision fields travel together. */
export const ExperienceSessionRefSchema = z.strictObject({
  sessionId: UuidSchema,
  expectedIntentRevision: IntentRevision,
});

/** A displayed, admitted link and immutable target; a stale card must not silently change destination. */
export const ExpectedContinuationSchema = z.strictObject({
  linkId: UuidSchema,
  assetId: AssetIdSchema,
  assetRevision: Revision,
});

/**
 * A cover the person moved past without opening it (#745): which offer, a coarse band of how long it was on screen,
 * and how it was left (to the next cover, by asking for more covers, or by leaving the covers). Routing state only,
 * stored while recording is on and never evidence that anything was read.
 */
export const CoverPassSchema = z.strictObject({
  offerId: UuidSchema,
  onScreen: z.enum(['under_1_5s', '1_5s_to_5s', 'over_5s']),
  way: z.enum(['next_cover', 'more_covers', 'left']),
});
/** The passes a request reports: covers of the hands since the last report, each offer at most once. */
const CoverPassesSchema = z
  .array(CoverPassSchema)
  .min(1)
  .max(9)
  .refine((passes) => new Set(passes.map((pass) => pass.offerId)).size === passes.length, 'One pass per offer.');

/**
 * Initial discovery omits `session`; resuming discovery names a session and its expected intent. `after` asks for more
 * covers: another hand after the one that decision dealt, in that format, with none of it opened (#745). It needs
 * `session`. `passes` reports the covers moved past since the last report.
 */
export const OpenDiscoveryRequestSchema = z
  .strictObject({
    commandId: CommandIdSchema,
    target: z.strictObject({ kind: z.literal('discover') }),
    session: ExperienceSessionRefSchema.optional(),
    capabilities: ClientCapabilities,
    recordingGeneration: RecordingGenerationSchema.optional(),
    after: z.strictObject({ decisionId: UuidSchema, format: Format }).optional(),
    passes: CoverPassesSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
    message: 'A supplied recording generation must be defined.',
  })
  .refine((r) => r.after === undefined || r.session !== undefined, {
    path: ['after'],
    message: 'More covers continue a session.',
  });

/**
 * A deliberate fresh revisit, such as opening Saved before Explore has an active encounter. It
 * may create a Composer session without a `from` offer/exposure. The consumer must recheck both
 * current asset admission/access and this exact immutable revision; a saved reference never
 * bypasses withdrawal. It returns a Composer outcome, not the interim direct exposure response.
 * Opening alone is not consumption or a return bonus. Local anchors/playheads are not uploaded.
 */
export const OpenRevisitRequestSchema = z
  .strictObject({
    commandId: CommandIdSchema,
    target: z.strictObject({ kind: z.literal('return'), assetId: AssetIdSchema, assetRevision: Revision }),
    session: ExperienceSessionRefSchema.optional(),
    capabilities: ClientCapabilities,
    recordingGeneration: RecordingGenerationSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
    message: 'A supplied recording generation must be defined.',
  });

/**
 * Opens a Part the person turned to on the cover of another one (`cover.parts`). `offerId` is the offer whose cover showed it: one of the
 * session's latest hand, not opened. The server checks that both are Parts of one series as it is served now. It answers like any move, with
 * an offer of the Part that was asked for, which is then activated; so what is stored as opened is that Part, and the offered one stays a
 * cover that was seen. `passes` may report it.
 */
export const OpenPartRequestSchema = z
  .strictObject({
    commandId: CommandIdSchema,
    target: z.strictObject({
      kind: z.literal('part'),
      offerId: UuidSchema,
      assetId: AssetIdSchema,
      assetRevision: Revision,
    }),
    session: ExperienceSessionRefSchema,
    capabilities: ClientCapabilities,
    recordingGeneration: RecordingGenerationSchema.optional(),
    passes: CoverPassesSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
    message: 'A supplied recording generation must be defined.',
  });

/**
 * Semantic moves, not gesture directions. A previous series step is a new forward navigation in
 * history; it is never platform Back. `return` is an explicit fresh revisit (for example Saved),
 * whose qualification/separation is decided by evidence policy. Restoring a parked Back entry is
 * local AccountScope state, sends no command/activation and earns no new return contribution.
 * Exact block offsets, playheads and play state stay private in that local scope, never this wire.
 * A vertical move is a new subject: it never offers another part of the series the person is in
 * (that is the `series` move) and keeps the person in `format`.
 */
export const NavigationIntentSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('vertical'),
    direction: z.enum(['next', 'previous']),
    /**
     * The format the person is in. A subject move stays in it while anything of it is eligible and
     * offers the other format only when nothing is. Optional: a request without it is ranked with no
     * format preference. It steers ranking only; it grants nothing and is not a stored preference.
     */
    format: Format.optional(),
  }),
  z.strictObject({
    mode: z.literal('series'),
    direction: z.enum(['next', 'previous']),
    expectedContinuation: ExpectedContinuationSchema.optional(),
  }),
  z.strictObject({ mode: z.literal('related'), expectedContinuation: ExpectedContinuationSchema.optional() }),
  z.strictObject({ mode: z.literal('variant'), to: Format }),
  z.strictObject({
    mode: z.literal('return'),
    target: z.strictObject({ assetId: AssetIdSchema, assetRevision: Revision }),
  }),
]);

/**
 * One ID per deliberate move, reused unchanged on retry. Expected intent fences an old offline
 * command. `from` names a previously activated, still-authorised/eligible offer and exposure of
 * this session and epoch, including a locally parked member restored by Back. Expected intent is
 * always the latest server session revision, never a parked entry's captured revision. A new
 * deliberate move from that member commits a new intent; Back itself sends no command.
 * The server derives owner/epoch from the authenticated AccountScope, never from body fields.
 */
export const NavigateExperienceRequestSchema = z
  .strictObject({
    commandId: CommandIdSchema,
    sessionId: UuidSchema,
    expectedIntentRevision: IntentRevision,
    from: z.strictObject({ offerId: UuidSchema, exposureId: UuidSchema }),
    intent: NavigationIntentSchema,
    recordingGeneration: RecordingGenerationSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
    message: 'A supplied recording generation must be defined.',
  });

const NavigationOutcomeFields = {
  commandId: CommandIdSchema,
  sessionId: UuidSchema,
  intentRevision: IntentRevision,
  /** Personal-scope catch-up watermark; separate from session intent revision. */
  revision: z.number().int().min(0),
  decisionId: UuidSchema,
  replayed: z.boolean(),
};

/**
 * Immutable receipt outcomes; a replay keeps its original pending state. No provider/network
 * wait on HTTP. Pending keeps the current encounter in place; exhaustion is a natural stopping
 * point and never fabricates Part N+1. No state auto-activates an offer or claims consumption.
 */
export const NavigationOutcomeSchema = z.discriminatedUnion('status', [
  z
    .strictObject({
      ...NavigationOutcomeFields,
      status: z.literal('ready'),
      offer: EncounterOfferSchema,
      bufferedOffers: z.array(EncounterOfferSchema).max(2),
    })
    .refine(({ offer, bufferedOffers }) => {
      const offers = [offer, ...bufferedOffers];
      return (
        new Set(offers.map((item) => item.offerId)).size === offers.length &&
        new Set(offers.map((item) => item.explanationUnitId)).size === offers.length
      );
    }, 'A buffer cannot repeat an offer or explanation through another format.'),
  z
    .strictObject({
      ...NavigationOutcomeFields,
      status: z.literal('pending'),
      reason: z.enum(['buffer_preparing', 'requested_supply_pending']),
      /** Present only when pending is backed by an existing, caller-authorised supply request. */
      requestId: UuidSchema.optional(),
    })
    .refine(
      (outcome) =>
        outcome.reason === 'requested_supply_pending'
          ? outcome.requestId !== undefined
          : outcome.requestId === undefined,
      'Supply pending requires a real request; buffer preparation has no supply request.',
    ),
  z.strictObject({
    ...NavigationOutcomeFields,
    status: z.literal('exhausted'),
    reason: z.enum([
      'no_eligible_content',
      'series_boundary',
      'no_related_ready',
      'variant_unavailable',
      'return_unavailable',
    ]),
  }),
]);

/**
 * Rechecks a prepared offer at activation, even after an identical navigation replay. No client
 * asset/position assertion can substitute for that authority check. The result is the existing
 * activation response plus the immutable asset/exposure lineage and session/offer identity.
 */
export const ActivateOfferRequestSchema = z
  .strictObject({
    commandId: CommandIdSchema,
    target: z.strictObject({
      kind: z.literal('offer'),
      sessionId: UuidSchema,
      offerId: UuidSchema,
      expectedIntentRevision: IntentRevision,
    }),
    recordingGeneration: RecordingGenerationSchema.optional(),
    /**
     * How long the offer's cover was on screen before this tap, in milliseconds, as the client measured it (#745). The
     * server keeps it only clamped to the time between the offer's creation and this activation on its own clock.
     */
    coverMs: z.number().int().min(0).max(900_000).optional(),
    passes: CoverPassesSchema.optional(),
  })
  .refine((r) => !Object.hasOwn(r, 'recordingGeneration') || r.recordingGeneration !== undefined, {
    path: ['recordingGeneration'],
    message: 'A supplied recording generation must be defined.',
  });

export const ActivateOfferResponseSchema = z.strictObject({
  commandId: CommandIdSchema,
  sessionId: UuidSchema,
  offerId: UuidSchema,
  intentRevision: IntentRevision,
  exposureId: UuidSchema,
  assetId: AssetIdSchema,
  assetRevision: Revision,
  kind: Format,
  activatedAt: z.iso.datetime(),
  revision: z.number().int().min(0),
  replayed: z.boolean(),
});

/** Public availability, not a prepared offer or rendering authority. No phantom target while pending. */
export const ContinuationStateSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('ready'),
    linkId: UuidSchema,
    target: z.strictObject({ assetId: AssetIdSchema, assetRevision: Revision }),
    metadata: EncounterMetadataSchema,
    relation: z.discriminatedUnion('kind', [SeriesStepRelationSchema, RelatedMoveRelationSchema]),
  }),
  /** Only an existing, caller-authorised durable supply request may make a continuation pending. */
  z.strictObject({ status: z.literal('pending'), requestId: UuidSchema }),
  z.strictObject({
    status: z.literal('unavailable'),
    reason: z.enum(['series_boundary', 'no_related_ready', 'withdrawn']),
  }),
]);

export const ExposureContextRequestSchema = z.strictObject({ exposureId: UuidSchema });

/**
 * A current authorised read, never an immutable receipt/offer snapshot. The consumer validates
 * own activated exposure, epoch, exact asset revision and current eligibility without creating an
 * exposure. `session` exists only for Composer members and returns the latest session intent for
 * catch-up after Back or a stale-intent conflict. Positions stay in AccountScope, never this read.
 */
export const ExposureContextResponseSchema = z.strictObject({
  exposureId: UuidSchema,
  assetId: AssetIdSchema,
  assetRevision: Revision,
  revision: z.number().int().min(0),
  session: z.strictObject({ sessionId: UuidSchema, intentRevision: IntentRevision }).optional(),
  actions: z.strictObject({ saved: z.boolean(), liked: z.boolean(), hidden: z.boolean() }),
  /**
   * Where this unit stands in its admitted series. `total` is the number of admitted `series_units` of that
   * series revision, never an invented figure (D-059, D-072).
   */
  series: SeriesPositionSchema.extend({ total: z.number().int().min(1).max(99) }).optional(),
  variants: EncounterOfferSchema.shape.variants,
  continuations: z.strictObject({
    seriesPrevious: ContinuationStateSchema.refine(
      (state) => state.status !== 'ready' || state.relation.kind === 'series_step',
      'A series continuation must describe a declared series step.',
    ),
    seriesNext: ContinuationStateSchema.refine(
      (state) => state.status !== 'ready' || state.relation.kind === 'series_step',
      'A series continuation must describe a declared series step.',
    ),
    related: ContinuationStateSchema.refine(
      (state) => state.status !== 'ready' || state.relation.kind === 'related_move',
      'A related continuation cannot be labelled as a series part.',
    ),
  }),
});

export type EncounterMetadata = z.infer<typeof EncounterMetadataSchema>;
export type EncounterOffer = z.infer<typeof EncounterOfferSchema>;
export type OfferCover = z.infer<typeof OfferCoverSchema>;
export type OpenDiscoveryRequest = z.infer<typeof OpenDiscoveryRequestSchema>;
export type OpenRevisitRequest = z.infer<typeof OpenRevisitRequestSchema>;
export type OpenPartRequest = z.infer<typeof OpenPartRequestSchema>;
export type NavigateExperienceRequest = z.infer<typeof NavigateExperienceRequestSchema>;
export type NavigationOutcome = z.infer<typeof NavigationOutcomeSchema>;
export type ActivateOfferRequest = z.infer<typeof ActivateOfferRequestSchema>;
export type CoverPass = z.infer<typeof CoverPassSchema>;
export type ContinuationState = z.infer<typeof ContinuationStateSchema>;
export type ExposureContextResponse = z.infer<typeof ExposureContextResponseSchema>;

export const navigateExperienceContract = oc
  .route({ method: 'POST', path: '/v1/experience/navigate', successStatus: 200, tags: ['experience'] })
  .input(NavigateExperienceRequestSchema)
  .output(NavigationOutcomeSchema);

export const exposureContextContract = oc
  .route({
    method: 'GET',
    path: '/v1/experience/exposures/{exposureId}/context',
    successStatus: 200,
    tags: ['experience'],
  })
  .input(ExposureContextRequestSchema)
  .output(ExposureContextResponseSchema);

/** No input: the answer comes from the caller's own reading and nothing else. */
export const ReadResumeRequestSchema = z.strictObject({});

/**
 * The next Part of a series the person has started and not yet opened (D-216): "Resume Part 2 of 3". It
 * is derived from the caller's own opened Scrolls and the admitted series, so it names no other
 * person's position and no place inside a Scroll. `part` and `total` are counted from the admitted
 * series, never declared (D-059). `resume` is null when there is nothing to pick up.
 */
export const ResumeResponseSchema = z.strictObject({
  resume: z
    .strictObject({
      assetId: AssetIdSchema,
      title: z.string().min(1).max(240),
      part: z.number().int().min(1).max(99),
      total: z.number().int().min(1).max(99),
    })
    .nullable(),
});
export type ResumeResponse = z.infer<typeof ResumeResponseSchema>;

/** `POST /v1/experience/resume/read`: a read of the caller's own state. It opens, writes and enqueues nothing. */
export const readResumeContract = oc
  .route({ method: 'POST', path: '/v1/experience/resume/read', successStatus: 200, tags: ['experience'] })
  .input(ReadResumeRequestSchema)
  .output(ResumeResponseSchema);
