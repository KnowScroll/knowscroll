import { READ_OWN_STANDING, type ReadOwnStanding } from '../../access/public.js';
import { FENCE_OWN_ACCOUNT, type FenceOwnAccount, type WithPersonalScope } from '../../identity/public.js';
import { makeSavedPage, type SavedCursorCodec } from '../application/saved-page.js';
import {
  CHECK_ASSET_AUDIENCE,
  READ_SAVED_PAGE_METADATA,
  type CheckAssetAudience,
  type ReadSavedPageMetadata,
} from '../../content/public.js';
import { READ_SAVED_PAGE } from '../public.js';
import { gateSavedPageMetadata } from './audience-gate.js';
import { savedPageCandidates } from './saved-page-store.js';

export function savedPageUseCase(deps: {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly codec: SavedCursorCodec;
  readonly metadata: ReadSavedPageMetadata;
  readonly readOwnStanding: ReadOwnStanding;
  /** Content's audience check: a Scroll ordered for a thread shows only to those still in it. */
  readonly audience: CheckAssetAudience;
}) {
  const { audience, metadata, ...rest } = deps;
  return makeSavedPage({
    ...rest,
    metadata: gateSavedPageMetadata(metadata, audience),
    candidates: savedPageCandidates,
  });
}

/** The API supplies only its scope and its opaque codec: whether kept Reels show is asked here, of the person (D-522). */
export function savedPageProviders<Config>(
  tokens: { readonly withPersonalScope: symbol; readonly config: symbol },
  codecOf: (config: Config) => SavedCursorCodec,
) {
  return [
    {
      provide: READ_SAVED_PAGE,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_SAVED_PAGE_METADATA,
        READ_OWN_STANDING,
        CHECK_ASSET_AUDIENCE,
        tokens.config,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        metadata: ReadSavedPageMetadata,
        readOwnStanding: ReadOwnStanding,
        audience: CheckAssetAudience,
        config: Config,
      ) => savedPageUseCase({ withScope, fenceOwn, metadata, readOwnStanding, audience, codec: codecOf(config) }),
    },
  ];
}
