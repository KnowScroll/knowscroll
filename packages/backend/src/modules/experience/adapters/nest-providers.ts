import { recordingChannelSelection } from './channel-certification.js';
import { READ_RECORDING_CHANNEL_SELECTION } from '../public.js';
import { checkRequestSource } from './request-source.js';
import { hasActivatedExposure, readVisitedAssets } from './visited-assets.js';
import { HAS_ACTIVATED_EXPOSURE, READ_VISITED_ASSETS } from '../public.js';
import { CHECK_REQUEST_SOURCE } from '../public.js';
import type { Kysely } from 'kysely';
import { READ_OWN_STANDING, type ReadOwnStanding } from '../../access/public.js';
import {
  READ_SAVED_PAGE_METADATA,
  type ReadSavedPageMetadata,
  READ_ENCOUNTER_ATTRIBUTION,
  type ReadEncounterAttribution,
  FIND_ASSET_FOR_ACTION,
  FIND_OPENABLE_ASSET,
  RENDER_SCROLL,
  READ_REVISION_TOPICS,
  CHECK_ASSET_AUDIENCE,
  type CheckAssetAudience,
  type ReadLivePictures,
  type ReadRevisionTopics,
  type FindAssetForAction,
  type FindOpenableAsset,
  type RenderScroll,
} from '../../content/public.js';
import { projectEncounterActivityQueue } from '../../evidence/public.js';
import {
  FENCE_OWN_ACCOUNT,
  READ_RECORDING_LIFECYCLE,
  type ReadRecordingLifecycle,
  type FenceOwnAccount,
  type PersonalScopeTx,
  type WithPersonalScope,
} from '../../identity/public.js';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import type { EnqueueJob } from '../../../infrastructure/jobs/enqueue.js';
import { notifyScopeChanged } from '../../../infrastructure/notices/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { advanceScopeRevision } from '../../../infrastructure/postgres/personal-scope.js';
import {
  completePersonalReceipt,
  findPersonalReceipt,
  insertPersonalReceipt,
  requestHash,
} from '../../../infrastructure/receipts/index.js';
import { makeActivateExposure } from '../application/activate-exposure.js';
import { makeApplyAction } from '../application/apply-action.js';
import { gateFindAsset, gateSavedPageMetadata, holdsOne } from './audience-gate.js';
import { hydratedSaved } from './saved-store.js';
import { makeApplyEncounterAction } from '../application/encounter-action.js';
import { makeCommitAction, makeRecordLegacyAction, makeEnqueueActionEvidence, readChannels } from './action-store.js';
import {
  readActivityLineage,
  ensureActivityLineage,
  readRoutingHistory,
  readActivityReconcilePage,
  recordActivation,
} from './navigation-store.js';
import {
  READ_ACTIVITY_LINEAGE,
  ENSURE_ACTIVITY_LINEAGE,
  READ_ROUTING_HISTORY,
  READ_ACTIVITY_RECONCILE_PAGE,
} from '../public.js';
import { makeOpenExposure } from '../application/open-exposure.js';
import { makeReadExposureDocument } from '../application/read-exposure-document.js';
import type { JsonValue } from '../application/ports.js';
import {
  READ_ACTION_FOR_EVIDENCE,
  READ_EXPOSURE_FOR_EVIDENCE,
  READ_RECORDING_SEGMENT,
  type ExperienceRecordingEffects,
} from '../public.js';
import {
  legacyRecording,
  recordingCommandHooks,
  withExperienceScope,
  requireRecordingEffects,
  readRecordingSegment,
} from './recording-store.js';
import {
  insertExposure,
  makeReadExposureForDocument,
  markExposureActivated,
  readActionForEvidence,
  readExposure,
  readExposureForEvidence,
  readSavedState,
  writeSavedState,
} from './postgres-store.js';

/** Injection tokens of experience's operations. */
export const APPLY_ACTION = Symbol('experience.applyAction');
export const LIST_SAVED = Symbol('experience.listSaved');
export const OPEN_EXPOSURE = Symbol('experience.openExposure');
export const ACTIVATE_EXPOSURE = Symbol('experience.activateExposure');
export const READ_EXPOSURE_DOCUMENT = Symbol('experience.readExposureDocument');

/** What the composition root must provide, by token. */
export interface ExperienceDependencyTokens {
  readonly database: symbol;
  readonly withPersonalScope: symbol;
  readonly enqueueJob: symbol;
}

/**
 * Reusable outer wiring (blueprint §22): Nest factory providers that build experience's commands
 * and queries from concrete adapters. Needs content's providers (`FIND_ASSET_FOR_ACTION`,
 * `FIND_OPENABLE_ASSET`, `RENDER_SCROLL`, `READ_REVISION_TOPICS`, `CHECK_ASSET_AUDIENCE`) in the same composition root. Only the apps' composition
 * roots import this file.
 */
export function experienceProviders(
  tokens: ExperienceDependencyTokens,
  options: {
    readonly recordingEffects?: symbol;
    /**
     * The token of the world's `ReadLivePictures` (#895, D-480), given only by a composition root that serves live code programs
     * (`KS_LIVE_PICTURES_ENABLED`, dev only). It may resolve to `undefined` (the switch is off): then nothing is read or sent.
     */
    readonly livePictures?: symbol;
  } = {},
) {
  return [
    {
      provide: APPLY_ENCOUNTER_ACTION,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_RECORDING_LIFECYCLE,
        tokens.enqueueJob,
        FIND_ASSET_FOR_ACTION,
        CHECK_ASSET_AUDIENCE,
        ...(options.recordingEffects ? [options.recordingEffects] : []),
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        lifecycle: ReadRecordingLifecycle,
        enqueue: EnqueueJob,
        findAsset: FindAssetForAction,
        audience: CheckAssetAudience,
        effects?: ExperienceRecordingEffects,
      ) =>
        makeApplyEncounterAction({
          ...commandPorts(withExperienceScope(withScope, fenceOwn), lifecycle),
          findAsset: gateFindAsset(findAsset, audience),
          readExposure: readExposureForEvidence,
          readChannels,
          commitAction: makeCommitAction(
            enqueue,
            lifecycle,
            options.recordingEffects ? requireRecordingEffects(effects) : undefined,
          ),
          advance: advanceScopeRevision,
          notify: notifyScopeChanged,
        }),
    },
    {
      provide: APPLY_ACTION,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_RECORDING_LIFECYCLE,
        tokens.enqueueJob,
        FIND_ASSET_FOR_ACTION,
        CHECK_ASSET_AUDIENCE,
        ...(options.recordingEffects ? [options.recordingEffects] : []),
      ],
      useFactory: (
        withPersonalScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        lifecycle: ReadRecordingLifecycle,
        enqueueJob: EnqueueJob,
        findAsset: FindAssetForAction,
        audience: CheckAssetAudience,
        effects?: ExperienceRecordingEffects,
      ) =>
        makeApplyAction({
          withPersonalScope: withExperienceScope(withPersonalScope, fenceOwn),
          hashRequest: (operation, request) => requestHash(operation, request),
          findReceipt: findPersonalReceipt,
          insertReceipt: insertPersonalReceipt,
          completeReceipt: (scope, commandId, outcome) => completePersonalReceipt(scope, commandId, outcome),
          findAsset: gateFindAsset(findAsset, audience),
          readSavedReference: async (scope, id) => {
            const s = await readChannels(scope, id);
            return s.savedRevision === undefined ? undefined : { assetRevision: s.savedRevision };
          },
          readSavedState,
          writeSavedState,
          recordAction: makeRecordLegacyAction(
            enqueueJob,
            lifecycle,
            options.recordingEffects ? requireRecordingEffects(effects) : undefined,
          ),
          enqueueActionEvidence: makeEnqueueActionEvidence(enqueueJob, lifecycle, effects),
          advanceRevision: advanceScopeRevision,
          notifyScopeChanged,
          newId: () => uuidv7(),
          now: () => new Date(),
        }),
    },
    {
      provide: LIST_SAVED,
      inject: [tokens.withPersonalScope, READ_SAVED_PAGE_METADATA, CHECK_ASSET_AUDIENCE, READ_OWN_STANDING],
      useFactory: (
        withScope: WithPersonalScope,
        metadata: ReadSavedPageMetadata,
        audience: CheckAssetAudience,
        readOwnStanding: ReadOwnStanding,
      ) => hydratedSaved(withScope, gateSavedPageMetadata(metadata, audience), readOwnStanding),
    },
    {
      provide: OPEN_EXPOSURE,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_RECORDING_LIFECYCLE,
        FIND_OPENABLE_ASSET,
        CHECK_ASSET_AUDIENCE,
      ],
      useFactory: (
        withPersonalScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        lifecycle: ReadRecordingLifecycle,
        findOpenableAsset: FindOpenableAsset,
        audience: CheckAssetAudience,
      ) =>
        makeOpenExposure({
          ...commandPorts(withExperienceScope(withPersonalScope, fenceOwn), lifecycle),
          findOpenableAsset,
          audienceHolds: holdsOne(audience),
          insertExposure,
        }),
    },
    {
      provide: ACTIVATE_EXPOSURE,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_RECORDING_LIFECYCLE,
        tokens.enqueueJob,
        READ_ENCOUNTER_ATTRIBUTION,
        ...(options.recordingEffects ? [options.recordingEffects] : []),
      ],
      useFactory: (
        withPersonalScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        lifecycle: ReadRecordingLifecycle,
        enqueue: EnqueueJob,
        metadata: ReadEncounterAttribution,
        effects?: ExperienceRecordingEffects,
      ) =>
        makeActivateExposure({
          ...commandPorts(withExperienceScope(withPersonalScope, fenceOwn), lifecycle),
          recording: recordingCommandHooks(
            metadata,
            lifecycle,
            options.recordingEffects ? requireRecordingEffects(effects) : undefined,
          ),
          readExposure,
          markActivated: async (scope, id, at, originalGeneration) => {
            await markExposureActivated(scope, id, at);
            const exposure = await readExposure(scope, id);
            if (exposure) {
              const m = await metadata(scope, { assetId: exposure.assetId, assetRevision: exposure.assetRevision });
              if (m && !effects) await recordActivation(scope, id, m, lifecycle, undefined, originalGeneration);
              if (!effects && (await legacyRecording(scope, originalGeneration, lifecycle)))
                await enqueue(scope, projectEncounterActivityQueue, {
                  v: 1,
                  universeId: scope.authority.universeId,
                  privacyEpoch: scope.authority.privacyEpoch,
                  exposureId: id,
                });
            }
          },
        }),
    },
    {
      provide: READ_EXPOSURE_DOCUMENT,
      inject: [
        tokens.database,
        RENDER_SCROLL,
        READ_REVISION_TOPICS,
        CHECK_ASSET_AUDIENCE,
        ...(options.livePictures === undefined ? [] : [options.livePictures]),
      ],
      useFactory: (
        db: Kysely<Database>,
        renderScroll: RenderScroll,
        readTopics: ReadRevisionTopics,
        audience: CheckAssetAudience,
        readLivePictures?: ReadLivePictures,
      ) =>
        makeReadExposureDocument({
          readExposure: makeReadExposureForDocument(db),
          renderScroll,
          readTopics,
          audienceHolds: holdsOne(audience),
          ...(readLivePictures === undefined ? {} : { readLivePictures }),
        }),
    },
  ];
}

/** The receipt and scope ports every experience command shares. */
function commandPorts(withPersonalScope: WithPersonalScope, lifecycle: ReadRecordingLifecycle) {
  return {
    withPersonalScope,
    recording: recordingCommandHooks(() => Promise.resolve(undefined), lifecycle),
    hashRequest: (operation: string, request: JsonValue) => requestHash(operation, request),
    findReceipt: findPersonalReceipt,
    insertReceipt: insertPersonalReceipt,
    completeReceipt: (scope: PersonalScopeTx, commandId: string, outcome: { readonly [key: string]: JsonValue }) =>
      completePersonalReceipt(scope, commandId, outcome),
    newId: () => uuidv7(),
    now: () => new Date(),
  };
}

/**
 * Experience's read ports for the evidence module (API and worker composition roots): one action
 * (for the action job) and one exposure's lineage (for observation intake and the projection).
 */
export function experienceEvidenceReadProviders() {
  return [
    {
      provide: READ_RECORDING_CHANNEL_SELECTION,
      inject: [READ_RECORDING_LIFECYCLE],
      useFactory: recordingChannelSelection,
    },
    { provide: READ_RECORDING_SEGMENT, useValue: readRecordingSegment },
    { provide: CHECK_REQUEST_SOURCE, useValue: checkRequestSource },
    { provide: READ_ACTIVITY_LINEAGE, useValue: readActivityLineage },
    { provide: ENSURE_ACTIVITY_LINEAGE, inject: [READ_RECORDING_LIFECYCLE], useFactory: ensureActivityLineage },
    { provide: READ_ROUTING_HISTORY, useValue: readRoutingHistory },
    { provide: READ_ACTIVITY_RECONCILE_PAGE, useValue: readActivityReconcilePage },
    { provide: READ_ACTION_FOR_EVIDENCE, useValue: readActionForEvidence },
    { provide: READ_EXPOSURE_FOR_EVIDENCE, useValue: readExposureForEvidence },
    { provide: READ_VISITED_ASSETS, useValue: readVisitedAssets },
    { provide: HAS_ACTIVATED_EXPOSURE, useValue: hasActivatedExposure },
  ];
}

export const APPLY_ENCOUNTER_ACTION = Symbol('experience.applyEncounterAction');
export {
  navigationProviders,
  NAVIGATION_PORTS,
  NAVIGATE_ENCOUNTER,
  ACTIVATE_OFFER,
  READ_EXPOSURE_CONTEXT,
  READ_RESUME,
  READ_SCROLL_OF_REEL,
} from './navigation-providers.js';

export { checkRequestSource } from './request-source.js';

export { experienceBufferSourceProviders } from './buffer-source.js';
export { readMetUnitIds } from './met-unit-ids.js';

export { keepPlaceUseCases, keepPlaceProviders, keepStore, type KeepPorts, type KeepStore } from './keep-providers.js';

export { keepRemovalUseCase, keepRemovalProviders, type KeepRemovalPorts } from './keep-remove-providers.js';

export { coverOutcomesPruneProviders } from './cover-outcomes-prune-providers.js';

export { notInterestedProviders, notInterestedUseCases } from './not-interested-providers.js';

export { savedPageProviders, savedPageUseCase } from './saved-page-providers.js';

// Owning factory seams for Actions fixtures; activation permits cannot be minted here.
export { makeRegionEncounters } from '../application/region-encounter.js';
export { makeNavigateEncounter, makeActivateOffer } from '../application/navigation.js';
export type { NavigationPorts, StoredOffer } from '../application/navigation-ports.js';

export { hasActivatedExposure, readVisitedAssets } from './visited-assets.js';
export { experienceOldScrollRemoval } from './old-scroll-removal.js';
