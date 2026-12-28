import type { ActivateExposureResponse } from '@knowscroll/contracts';
import { z } from 'zod';
import { CoverageAuthoritySchema } from '../../content/public.js';
import { GeographyRegionConstraintSchema } from '../../geography/public.js';
import type { ReadOwnRegionConstraint } from '../../geography/public.js';
import type {
  ActivateOfferRequest,
  CoverPass,
  EncounterOffer,
  ExposureContextResponse,
  NavigateExperienceRequest,
  NavigationOutcome,
  OpenDiscoveryRequest,
  OpenPartRequest,
  OpenRevisitRequest,
  ProblemCode,
  RegionEncounterOpenRequest,
} from '@knowscroll/contracts';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type {
  ReadDiscoveryCandidates,
  ReadExactEncounter,
  ReadOfferEncounter,
  ReadContinuations,
  ReadSeriesTotal,
  ResolveContinuityLink,
  ReadEncounterAttribution,
  Catalogue,
  EncounterRef,
  EncounterAttribution,
  ReadRegionEncounterCandidates,
  LockRegionEncounterCandidates,
} from '../../content/public.js';
import type {
  ComposeEncounter,
  PersistComposerDecision,
  ReadComposerBuffer,
  PurgeExpiredComposerBuffer,
  ReadPreparedEvidenceInput,
  ReadInterestContext,
  ReadMetUnitIds,
  ReleaseComposerBuffer,
  RequestBufferPreparation,
} from '../../composer/public.js';
import type { ReadActivityStatistics } from '../../evidence/public.js';
import type { CommandPorts, JsonValue, NewExposure } from './ports.js';
export const OfferRegionConstraintSchema = z.strictObject({
  version: z.literal('offer-region-constraint.v1'),
  region: GeographyRegionConstraintSchema,
  coverage: CoverageAuthoritySchema,
});
export type OfferRegionConstraint = z.infer<typeof OfferRegionConstraintSchema>;
declare const regionActivationPermit: unique symbol;
/** Not constructible from IDs/JSON. Runtime identity is minted only after live checks. */
export interface RegionActivationPermit {
  readonly [regionActivationPermit]: true;
}
export interface ComposerSession {
  readonly id: string;
  readonly intentRevision: number;
  readonly capabilities: JsonValue;
  readonly privacyEpoch: number;
}
export interface StoredOffer {
  readonly policyVersion: 'offer.v0';
  readonly id: string;
  readonly sessionId: string;
  readonly intentRevision: number;
  readonly privacyEpoch: number;
  readonly descriptor: EncounterOffer;
  readonly mode: 'vertical' | 'series' | 'related' | 'variant' | 'return';
  readonly source?: { readonly offerId: string; readonly exposureId: string };
  readonly link?: { readonly linkId: string; readonly revision: number };
  readonly expiresAt: string;
  readonly regionConstraint?: OfferRegionConstraint;
}
export interface ActivatedMember {
  readonly offer: StoredOffer;
  readonly exposureId: string;
  readonly activatedAt: string;
}
export interface ActivityLineage extends EncounterRef {
  readonly exposureId: string;
  readonly kind: 'reel' | 'scroll';
  readonly activatedAt: string;
  readonly explanationUnitId: string;
  readonly facets: readonly string[];
  readonly liked: boolean;
  readonly saved: boolean;
  readonly horizontal: boolean;
  readonly returned: boolean;
  readonly actionRevision: number;
  readonly navigationRevision: number;
}
export interface RoutingHistory {
  readonly recent: readonly {
    readonly exposureId: string;
    readonly activatedAt: string;
    readonly explanationUnitId: string;
    readonly facets: readonly string[];
    /** Non-incidental topics of the encounter, when its attribution was recorded with them. */
    readonly topicIds?: readonly string[];
  }[];
  readonly established: readonly {
    readonly explanationUnitId: string;
    readonly encountered: boolean;
    /** When the newest activated exposure of the explanation, in either format, happened; absent when none. */
    readonly lastEncounteredAt?: string;
    readonly facets: readonly { readonly facetId: string; readonly encountered: boolean }[];
  }[];
  readonly hiddenAssetIds: readonly string[];
}
export interface NavigationPorts extends CommandPorts {
  /** The topic catalogue: the system of each topic a decision names. */
  readonly catalogue: Catalogue;
  readonly readRegionConstraint: ReadOwnRegionConstraint;
  readonly readRegionCandidates: ReadRegionEncounterCandidates;
  readonly lockRegionCandidates: LockRegionEncounterCandidates;
  readonly readSession: (scope: PersonalScopeTx, id: string) => Promise<ComposerSession | undefined>;
  readonly writeSession: (
    scope: PersonalScopeTx,
    session: ComposerSession,
    intent: JsonValue,
    creates: boolean,
  ) => Promise<void>;
  readonly readOffer: (scope: PersonalScopeTx, id: string) => Promise<StoredOffer | undefined>;
  readonly readOwnedOffers: (scope: PersonalScopeTx, ids: readonly string[]) => Promise<readonly StoredOffer[]>;
  readonly readMember: (
    scope: PersonalScopeTx,
    sessionId: string,
    offerId: string,
    exposureId?: string,
  ) => Promise<ActivatedMember | undefined>;
  readonly insertOffers: (scope: PersonalScopeTx, offers: readonly StoredOffer[]) => Promise<void>;
  readonly bindOffer: (
    scope: PersonalScopeTx,
    offerId: string,
    exposureId: string,
    regionPermit?: RegionActivationPermit,
  ) => Promise<void>;
  readonly readHidden: (scope: PersonalScopeTx, assetIds: readonly string[]) => Promise<readonly string[]>;
  /** The subset (at most 100) the person marked "Not interested" and that has not lapsed (D-055). */
  readonly readNotInterested: (scope: PersonalScopeTx, assetIds: readonly string[]) => Promise<readonly string[]>;
  readonly readDiscoveryCandidates: ReadDiscoveryCandidates;
  /** The explanation units the person has met (newest first, bounded); read only when the policy wants unseen first. */
  readonly readMetUnitIds?: ReadMetUnitIds;
  /** The person's top interest topics, planned units and roll-ups; read only when the policy reads lanes (v3, D-420). */
  readonly readInterestContext?: ReadInterestContext;
  readonly readExactEncounter: ReadExactEncounter;
  /** The exact read that commits an offer, with the cover a declaring client draws (`offer-cover.v1`). */
  readonly readOfferEncounter: ReadOfferEncounter;
  /**
   * Cover outcomes (#745), routing state and never evidence. Each write is dropped unless recording is on at
   * `generation` and the offer was made at that same generation; a pass is dropped for an offer already opened.
   */
  readonly recordCoverPasses: (
    scope: PersonalScopeTx,
    passes: readonly CoverPass[],
    generation: number,
  ) => Promise<void>;
  readonly recordCoverOpened: (
    scope: PersonalScopeTx,
    offerId: string,
    coverMs: number,
    generation: number,
  ) => Promise<void>;
  readonly readSessionCovers: (scope: PersonalScopeTx, sessionId: string) => Promise<SessionCovers>;
  readonly readContinuations: ReadContinuations;
  readonly readSeriesTotal: ReadSeriesTotal;
  readonly resolveContinuityLink: ResolveContinuityLink;
  readonly readAttribution: ReadEncounterAttribution;
  readonly readPrepared: ReadPreparedEvidenceInput;
  /** The person's activity per topic alone: what the format leaning reads, without the rest of the prepared input. */
  readonly readTopicStatistics: ReadActivityStatistics;
  readonly compose: ComposeEncounter;
  readonly persistDecision: PersistComposerDecision;
  /**
   * Worker-prepared vertical buffers (blueprint §9). Absent in compositions without the buffer
   * job: navigation then ranks for itself, which is always correct.
   */
  readonly buffers?: {
    readonly read: ReadComposerBuffer;
    readonly release: ReleaseComposerBuffer;
    readonly purgeExpired: PurgeExpiredComposerBuffer;
    readonly requestPreparation: RequestBufferPreparation;
  };
  readonly insertExposure: (scope: PersonalScopeTx, exposure: NewExposure) => Promise<void>;
  readonly markActivated: (scope: PersonalScopeTx, exposureId: string, at: Date) => Promise<void>;
  readonly recordActivation: (
    scope: PersonalScopeTx,
    exposureId: string,
    metadata: EncounterAttribution,
    offer?: StoredOffer,
    originalGeneration?: number,
  ) => Promise<void>;
  readonly enqueueActivity: (scope: PersonalScopeTx, exposureId: string, originalGeneration?: number) => Promise<void>;
  readonly advanceRevision: (scope: PersonalScopeTx) => Promise<number>;
  readonly notify: (
    scope: PersonalScopeTx,
    change: { readonly revision: number; readonly eventId: string },
  ) => Promise<void>;
  readonly readContextBase: (
    scope: PersonalScopeTx,
    exposureId: string,
  ) => Promise<
    | {
        readonly ref: EncounterRef;
        readonly capabilities: JsonValue;
        readonly session?: { readonly sessionId: string; readonly intentRevision: number };
        readonly actions: ExposureContextResponse['actions'];
      }
    | undefined
  >;
}
/** For "more covers" (#745): the decision of the session's latest hand, and what its hands dealt and nobody opened. */
export interface SessionCovers {
  readonly latest?: { readonly decisionId: string; readonly intentRevision: number };
  readonly dealtNotOpened: readonly string[];
}
export type NavigationCommand =
  OpenDiscoveryRequest | OpenRevisitRequest | OpenPartRequest | NavigateExperienceRequest | RegionEncounterOpenRequest;
export type NavigationResult =
  | { readonly kind: 'accepted'; readonly outcome: NavigationOutcome }
  | { readonly kind: 'refused'; readonly code: ProblemCode };
export type NavigateEncounter = (authority: PersonalAuthority, command: NavigationCommand) => Promise<NavigationResult>;
export type ActivateOffer = (
  authority: PersonalAuthority,
  command: ActivateOfferRequest,
) => Promise<
  | { readonly kind: 'accepted'; readonly outcome: ActivateExposureResponse }
  | { readonly kind: 'refused'; readonly code: ProblemCode }
>;
export type ReadExposureContext = (
  authority: PersonalAuthority,
  exposureId: string,
) => Promise<
  | { readonly kind: 'read'; readonly context: ExposureContextResponse }
  | { readonly kind: 'refused'; readonly code: ProblemCode }
>;
