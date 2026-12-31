import { READ_OWN_STANDING, type ReadOwnStanding } from '@knowscroll/backend/modules/access';
import type { Provider } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '@knowscroll/backend/infrastructure/config';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { FENCE_OWN_ACCOUNT, type FenceOwnAccount } from '@knowscroll/backend/modules/identity';
import { accountAccessUseCases } from '@knowscroll/backend/modules/identity/nest-providers';
import {
  ACTIVATE_EXPOSURE,
  APPLY_ACTION,
  LIST_SAVED,
  OPEN_EXPOSURE,
  READ_EXPOSURE_DOCUMENT,
  experienceEvidenceReadProviders,
  experienceProviders,
  keepPlaceProviders,
  keepRemovalProviders,
  navigationProviders,
  notInterestedProviders,
  savedPageUseCase,
  NAVIGATE_ENCOUNTER,
  ACTIVATE_OFFER,
  READ_EXPOSURE_CONTEXT,
  READ_RESUME,
  READ_SCROLL_OF_REEL,
  APPLY_ENCOUNTER_ACTION,
} from '@knowscroll/backend/modules/experience/nest-providers';
import { makeReadLivePictures } from '@knowscroll/backend/modules/content/nest-providers';
import {
  KEEP_PLACE_USE_CASES,
  KEEP_REMOVAL_USE_CASE,
  NOT_INTERESTED_USE_CASES,
  READ_SAVED_PAGE,
  EXPERIENCE_RECORDING_EFFECTS,
} from '@knowscroll/backend/modules/experience';
import {
  composerBufferProviders,
  composerRecordingProviders,
} from '@knowscroll/backend/modules/composer/nest-providers';
import {
  CHECK_ASSET_AUDIENCE,
  READ_LIVE_PICTURES,
  READ_SAVED_PAGE_METADATA,
  type CheckAssetAudience,
  type ReadLivePictures,
  type ReadSavedPageMetadata,
} from '@knowscroll/backend/modules/content';
import type { WithPersonalScope } from '@knowscroll/backend/modules/identity';
import { RECORD_GAP_SIGNALS } from '@knowscroll/backend/modules/supply';
import { savedCursors } from '../http/saved-cursors.js';
import { API_CONFIG, DATABASE, ENQUEUE_JOB, LOG_EVENT, WITH_PERSONAL_SCOPE } from '../tokens.js';

/**
 * Experience wiring for the API composition root: which adapters implement experience's ports, and
 * the read ports the evidence intake uses (an exposure's lineage).
 */
export const experienceWiring: Provider[] = [
  ...experienceProviders(
    { database: DATABASE, withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB },
    { recordingEffects: EXPERIENCE_RECORDING_EFFECTS, livePictures: READ_LIVE_PICTURES },
  ),
  // Live code programs (#895, D-480) are read only in a world whose switch is on (dev); `undefined` reads and sends nothing.
  {
    provide: READ_LIVE_PICTURES,
    inject: [DATABASE, API_CONFIG],
    useFactory: (db: Kysely<Database>, config: ApiConfig): ReadLivePictures | undefined =>
      config.livePicturesEnabled ? makeReadLivePictures(db) : undefined,
  },
  ...experienceEvidenceReadProviders(),
  // Keep needs Identity's actual root-held own-account UPDATE barrier, not plain context.
  // Bind only this port; no lifecycle invalidation or pair-access consumer is mounted.
  {
    provide: FENCE_OWN_ACCOUNT,
    inject: [DATABASE, API_CONFIG],
    useFactory: (db: Kysely<Database>, config: ApiConfig): FenceOwnAccount =>
      accountAccessUseCases({ db, lockTimeoutMs: config.scopeLockTimeoutMs }).fenceOwnAccount,
  },
  {
    provide: READ_SAVED_PAGE,
    inject: [
      WITH_PERSONAL_SCOPE,
      FENCE_OWN_ACCOUNT,
      READ_SAVED_PAGE_METADATA,
      READ_OWN_STANDING,
      CHECK_ASSET_AUDIENCE,
      API_CONFIG,
    ],
    useFactory: (
      withScope: WithPersonalScope,
      fenceOwn: FenceOwnAccount,
      metadata: ReadSavedPageMetadata,
      readOwnStanding: ReadOwnStanding,
      audience: CheckAssetAudience,
      config: ApiConfig,
    ) =>
      savedPageUseCase({
        withScope,
        fenceOwn,
        metadata,
        readOwnStanding,
        audience,
        codec: savedCursors(`${config.world}:${config.identity.publicOrigin}`),
      }),
  },
  ...keepPlaceProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  ...keepRemovalProviders(
    { withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB },
    { recordingEffects: EXPERIENCE_RECORDING_EFFECTS },
  ),
  ...notInterestedProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
  // A decision that shows content running out records it in the same transaction, for the gap loop (#674, D-414); off unless configured.
  ...composerRecordingProviders({ isOperator: () => false }, API_CONFIG, RECORD_GAP_SIGNALS, LOG_EVENT),
  ...composerBufferProviders({ enqueueJob: ENQUEUE_JOB }),
  ...navigationProviders(
    { withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB },
    { region: true, recordingEffects: EXPERIENCE_RECORDING_EFFECTS, buffers: true },
  ),
];

export {
  READ_SAVED_PAGE,
  KEEP_PLACE_USE_CASES,
  KEEP_REMOVAL_USE_CASE,
  NOT_INTERESTED_USE_CASES,
  ACTIVATE_EXPOSURE,
  APPLY_ACTION,
  LIST_SAVED,
  OPEN_EXPOSURE,
  READ_EXPOSURE_DOCUMENT,
  NAVIGATE_ENCOUNTER,
  ACTIVATE_OFFER,
  READ_EXPOSURE_CONTEXT,
  READ_RESUME,
  READ_SCROLL_OF_REEL,
  APPLY_ENCOUNTER_ACTION,
};
