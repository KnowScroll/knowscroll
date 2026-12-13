import type { AccountAccess, PersonalScopeTx } from '../../identity/public.js';
import { openRequestIfAllowed } from '../domain/friends.js';
import type { SocialPorts } from './ports.js';

/**
 * Opens a friend request from the caller to the other person of a pair the caller has already fenced, when the rules allow it, and
 * otherwise does nothing: not when they are friends, when a request stands either way or is cooling off after a decline, when
 * either has blocked the other, or when either has no claimed sharing profile. It never says which, so a person cannot learn a
 * block or a standing request from it. It is for another module's command that sends a request along with its own work (a room
 * joined by a link); it makes the same request `request` does, and accepts nothing.
 *
 * The caller holds the pair's account fence (`fencePair`), which is where `pair` comes from, and so takes the friendship row after
 * its own locks, in the order Social's own commands take them. The request is the caller's own act inside the caller's transaction:
 * it leaves no receipt of its own, because the caller's command has one.
 */
export function makeRequestFriendshipIfAllowed(p: Pick<SocialPorts, 'store' | 'newId'>) {
  return async (
    scope: PersonalScopeTx,
    pair: { readonly owner: AccountAccess; readonly peer: AccountAccess },
    now: Date,
  ): Promise<void> => {
    const { owner, peer } = pair;
    if (scope.authority.actor.kind !== 'account' || scope.authority.actor.accountId !== owner.accountId) return;
    if (owner.accountId === peer.accountId) return;
    if (!(await p.store.profile(scope, { accountId: owner.accountId }))) return;
    if (!(await p.store.profile(scope, { accountId: peer.accountId }))) return;
    const locked = await p.store.lockPair(scope, owner.accountId, peer.accountId, true);
    if (!locked) return;
    const opened = openRequestIfAllowed(locked.pair, owner.accountId, now.getTime(), p.newId());
    if (opened !== undefined) await p.store.savePair(locked, opened);
  };
}
