import type { PublicPersonRef } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { talkFailure } from './talk-failure';

const VERSION = 'sharing.v1' as const;

/**
 * What a room's people panel offers beside a person (V6_P07).
 * - `add`: not a friend and not blocked, so "Add friend" sends Social's friend request, bound to the revision just read.
 * - `requested`: the person's own request is already on its way.
 * - `none`: a friend, a person they blocked, a person who asked them first, or anyone the pair cannot be read for. The panel says nothing
 *   of why: a person who blocked the reader is never told apart from one the reader may not add.
 */
export type FriendOffer =
  { readonly kind: 'add'; readonly pairRevision: number } | { readonly kind: 'requested' } | { readonly kind: 'none' };

/** Reads the pair with one person. A read changes nothing and tells nobody; any failure offers nothing. */
export async function readFriendOffer(scope: AccountScope, person: PublicPersonRef): Promise<FriendOffer> {
  try {
    const answer = await scope.api.sharing.pair({ version: VERSION, peerPersonId: person.personId });
    if (answer.status !== 'available') return { kind: 'none' };
    const { pair } = answer;
    if (pair.state === 'none') return { kind: 'add', pairRevision: pair.pairRevision };
    return pair.state === 'outgoing' ? { kind: 'requested' } : { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
}

export type FriendRequestOutcome = 'done' | 'stale' | 'unavailable' | 'offline' | 'failed' | 'ended';

/**
 * Sends the friend request Social already has, to this person by handle. The person and the revision read are named in the command, so
 * the request cannot reach someone else if a handle changed hands, and a pair that changed meanwhile answers `stale`: read it again.
 * A retry with the same `commandId` after an unknown outcome is the same request.
 */
export async function sendFriendRequest(
  scope: AccountScope,
  person: PublicPersonRef,
  pairRevision: number,
  commandId: string,
): Promise<FriendRequestOutcome> {
  try {
    await scope.api.sharing.request({
      version: VERSION,
      commandId,
      expectedPeerPersonId: person.personId,
      expectedPairRevision: pairRevision,
      target: { kind: 'handle', handle: person.handle },
    });
    return 'done';
  } catch (error) {
    return talkFailure(error);
  }
}
