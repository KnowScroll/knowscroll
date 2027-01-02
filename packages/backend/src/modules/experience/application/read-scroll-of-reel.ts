import type { ProblemCode, ScrollOfReelResponse } from '@knowscroll/contracts';
import type { FindScrollOfReel } from '../../content/public.js';
import type { PersonalAuthority } from '../../identity/public.js';
import type { NavigationPorts } from './navigation-ports.js';
import { scopeCode } from './navigation-support.js';

export type ReadScrollOfReelResult =
  ({ readonly kind: 'read' } & ScrollOfReelResponse) | { readonly kind: 'refused'; readonly code: ProblemCode };
export type ReadScrollOfReel = (authority: PersonalAuthority, reelId: string) => Promise<ReadScrollOfReelResult>;

/**
 * `GET /v1/experience/reels/{assetId}/scroll`: where a Reel link leads for a person who has no Reels (feature control, D-522). It names
 * a Scroll and says nothing of the Reel: one that does not exist and one without a Scroll are the same answer.
 */
export function makeReadScrollOfReel(
  p: Pick<NavigationPorts, 'withPersonalScope'> & { readonly findScrollOfReel: FindScrollOfReel },
): ReadScrollOfReel {
  return async (authority, reelId) => {
    const entered = await p.withPersonalScope(authority, (scope) => p.findScrollOfReel(scope, reelId));
    if (entered.kind !== 'entered') return { kind: 'refused', code: scopeCode(entered.refusal.kind) };
    return { kind: 'read', scroll: entered.value === undefined ? null : { assetId: entered.value } };
  };
}
