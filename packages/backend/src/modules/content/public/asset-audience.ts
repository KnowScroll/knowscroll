import type { PersonalAuthority, ReadOn } from '../../identity/public.js';

/**
 * Which of these assets may this caller open, read, act on or see in a list. The answer is a subset of `assetIds`. Reads on `on`: a
 * caller inside a personal write passes its scope, so the read uses that transaction and never a second connection.
 */
export type CheckAssetAudience = (
  on: ReadOn,
  authority: PersonalAuthority,
  assetIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export const CHECK_ASSET_AUDIENCE = Symbol('content.checkAssetAudience');
