import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { readFriendOffer, sendFriendRequest } from './room-add-friend';

const id = (n: number) => `0199e000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const lena = { kind: 'person' as const, personId: id(11), handle: 'ci.lena', displayName: 'Lena' };
const envelope = { version: 'sharing.v1', scope: { accountId: id(2), privacyEpoch: 1 } };
const problem = (code: 'SHARING_REVISION_STALE' | 'SHARING_UNAVAILABLE', status: number) =>
  new ORPCError(code, { status, data: problemDetails(code) });

const pairOf = (pair: Record<string, unknown>) => ({ ...envelope, status: 'available', pair: { peer: lena, ...pair } });

function scopeOf(api: { pair?: (input: unknown) => Promise<unknown>; request?: (input: unknown) => Promise<unknown> }) {
  const calls: { path: string; input: unknown }[] = [];
  const scope = {
    active: true,
    api: {
      sharing: {
        pair: (input: unknown) => {
          calls.push({ path: 'pair', input });
          return api.pair?.(input) ?? Promise.reject(new Error('no pair'));
        },
        request: (input: unknown) => {
          calls.push({ path: 'request', input });
          return api.request?.(input) ?? Promise.reject(new Error('no request'));
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, calls };
}

describe('who a person may add as a friend from a room (V6_P07)', () => {
  it('offers Add friend to someone who is neither a friend nor blocked, with the revision the request must carry', async () => {
    const { scope, calls } = scopeOf({ pair: () => Promise.resolve(pairOf({ state: 'none', pairRevision: 4 })) });
    expect(await readFriendOffer(scope, lena)).toEqual({ kind: 'add', pairRevision: 4 });
    expect(calls[0]).toEqual({ path: 'pair', input: { version: 'sharing.v1', peerPersonId: lena.personId } });
  });

  it('says a request is already on its way, and offers nothing for a friend, a blocked person or a request from them', async () => {
    const states: [Record<string, unknown>, string][] = [
      [{ state: 'outgoing', pairRevision: 5, requestId: id(90) }, 'requested'],
      [{ state: 'friends', pairRevision: 5, availability: { state: 'unknown' } }, 'none'],
      [{ state: 'blocked', pairRevision: 5 }, 'none'],
      [{ state: 'incoming', pairRevision: 5, requestId: id(91) }, 'none'],
    ];
    for (const [pair, kind] of states) {
      const { scope } = scopeOf({ pair: () => Promise.resolve(pairOf(pair)) });
      expect((await readFriendOffer(scope, lena)).kind, JSON.stringify(pair)).toBe(kind);
    }
  });

  it('offers nothing when the pair cannot be read, whatever the reason: it is never a reason to say anyone blocked anyone', async () => {
    const hidden = scopeOf({ pair: () => Promise.resolve({ ...envelope, status: 'unavailable' }) });
    expect(await readFriendOffer(hidden.scope, lena)).toEqual({ kind: 'none' });
    const failed = scopeOf({ pair: () => Promise.reject(new TypeError('fetch failed')) });
    expect(await readFriendOffer(failed.scope, lena)).toEqual({ kind: 'none' });
  });

  it('sends Social’s own friend request by handle, bound to the person and the revision read', async () => {
    const { scope, calls } = scopeOf({
      request: () => Promise.resolve({ ...envelope, outcome: 'accepted', operation: 'friend.request' }),
    });
    expect(await sendFriendRequest(scope, lena, 4, id(99))).toBe('done');
    expect(calls[0]).toEqual({
      path: 'request',
      input: {
        version: 'sharing.v1',
        commandId: id(99),
        expectedPeerPersonId: lena.personId,
        expectedPairRevision: 4,
        target: { kind: 'handle', handle: 'ci.lena' },
      },
    });
  });

  it('classifies a request that did not go: a stale revision is read again, a refusal says nothing more', async () => {
    const stale = scopeOf({ request: () => Promise.reject(problem('SHARING_REVISION_STALE', 409)) });
    expect(await sendFriendRequest(stale.scope, lena, 4, id(99))).toBe('stale');
    const refused = scopeOf({ request: () => Promise.reject(problem('SHARING_UNAVAILABLE', 404)) });
    expect(await sendFriendRequest(refused.scope, lena, 4, id(99))).toBe('unavailable');
    const offline = scopeOf({ request: () => Promise.reject(new TypeError('fetch failed')) });
    expect(await sendFriendRequest(offline.scope, lena, 4, id(99))).toBe('offline');
  });
});
