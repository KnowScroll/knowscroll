import { isContractProcedure } from '@orpc/contract';
import { describe, expect, it } from 'vitest';
import { FEATURE_NAMES } from './access.js';
import { featuresOfPath, routeFeatures, routesOf } from './route-features.js';
import { apiContract } from './router.js';

/** Every path of the contract, found without the table. */
function pathsOf(contract: unknown): string[] {
  if (isContractProcedure(contract)) return [contract['~orpc'].route.path ?? 'no path'];
  return Object.values(contract as object).flatMap(pathsOf);
}

/**
 * Every path of the contract with what it needs, written out a second time by hand. A path that moves to another list, above all to the
 * one that is always on, opens or closes it for people: change it here too, and only on purpose.
 */
const EXACTLY: Readonly<Record<string, readonly string[]>> = {
  reels: ['/v1/media/grants'],
  universe: [
    '/v1/account/universe/first-open',
    '/v1/experience/region/open',
    '/v1/experience/region/preview',
    '/v1/social/visits/read',
    '/v1/universe/emerging/read',
    '/v1/universe/formation/acknowledge',
    '/v1/universe/formation/claim',
    '/v1/universe/formation/read',
    '/v1/universe/galaxy-moments/claim',
    '/v1/universe/galaxy-moments/finish',
    '/v1/universe/galaxy-moments/read',
    '/v1/universe/geography/deltas/read',
    '/v1/universe/geography/read',
    '/v1/universe/places/concepts/read',
    '/v1/universe/places/groups/read',
    '/v1/universe/region/scrolls/read',
    '/v1/universe/scenes/chunks/read',
    '/v1/universe/scenes/manifest/read',
    '/v1/universe/scenes/sky/read',
    '/v1/universe/system/finds/read',
  ],
  talk: [
    '/v1/social/conversations/challenge/lock',
    '/v1/social/conversations/changes',
    '/v1/social/conversations/history',
    '/v1/social/conversations/inbox',
    '/v1/social/conversations/leave',
    '/v1/social/conversations/mark-read',
    '/v1/social/conversations/mute',
    '/v1/social/conversations/react',
    '/v1/social/conversations/read',
    '/v1/social/conversations/send',
    '/v1/social/conversations/send/read',
    '/v1/social/conversations/start',
    '/v1/social/search',
  ],
  threads: [
    '/v1/social/scenarios/choose',
    '/v1/social/scenarios/draft',
    '/v1/social/scenarios/draft/read',
    '/v1/social/scenarios/list',
    '/v1/social/scenarios/remove',
    '/v1/social/threads/calls/lock',
    '/v1/social/threads/calls/read',
    '/v1/social/threads/changes',
    '/v1/social/threads/create',
    '/v1/social/threads/history',
    '/v1/social/threads/inbox',
    '/v1/social/threads/invite',
    '/v1/social/threads/leave',
    '/v1/social/threads/mark-read',
    '/v1/social/threads/mute',
    '/v1/social/threads/places/hide',
    '/v1/social/threads/places/read',
    '/v1/social/threads/places/set',
    '/v1/social/threads/react',
    '/v1/social/threads/read',
    '/v1/social/threads/respond',
    '/v1/social/threads/send',
    '/v1/social/threads/snippets/open',
  ],
  rooms: [
    '/v1/matchmaker/invites/answer',
    '/v1/matchmaker/invites/read',
    '/v1/notices/mark-read',
    '/v1/notices/read',
    '/v1/rooms/away/dismiss',
    '/v1/rooms/channels/read',
    '/v1/rooms/debates/vote',
    '/v1/rooms/discussions/changes',
    '/v1/rooms/discussions/create',
    '/v1/rooms/discussions/history',
    '/v1/rooms/discussions/mark-read',
    '/v1/rooms/discussions/pin',
    '/v1/rooms/discussions/react',
    '/v1/rooms/discussions/read',
    '/v1/rooms/discussions/send',
    '/v1/rooms/discussions/snippets/open',
    '/v1/rooms/discussions/useful',
    '/v1/rooms/feed/post',
    '/v1/rooms/feed/read',
    '/v1/rooms/feed/vote',
    '/v1/rooms/inhabitants/ask',
    '/v1/rooms/invite',
    '/v1/rooms/join',
    '/v1/rooms/leave',
    '/v1/rooms/links/join',
    '/v1/rooms/links/resolve',
    '/v1/rooms/list',
    '/v1/rooms/members/read',
    '/v1/rooms/preferences',
    '/v1/rooms/presence',
    '/v1/rooms/private/create',
    '/v1/rooms/private/delete',
    '/v1/rooms/private/invites-open',
    '/v1/rooms/private/links/create',
    '/v1/rooms/private/links/revoke',
    '/v1/rooms/private/look',
    '/v1/rooms/private/members/remove',
    '/v1/rooms/private/rename',
    '/v1/rooms/questions/leave',
    '/v1/rooms/questions/notice',
    '/v1/rooms/read',
    '/v1/rooms/sky/name',
    '/v1/rooms/sky/read',
    '/v1/rooms/stations',
    '/v1/rooms/topics/list',
  ],
  'rooms and reels': [
    '/v1/rooms/discussions/reel',
    '/v1/rooms/watch/join',
    '/v1/rooms/watch/leave',
    '/v1/rooms/watch/read',
    '/v1/rooms/watch/reels',
    '/v1/rooms/watch/start',
    '/v1/rooms/watch/stop',
  ],
  'always on': [
    '/auth/deletion/retry',
    '/auth/deletion/{receiptId}',
    '/auth/peek',
    '/auth/redeem',
    '/auth/session',
    '/auth/sign-in',
    '/auth/sign-out',
    '/health',
    '/s/preview',
    '/v1/account/access',
    '/v1/account/delete',
    '/v1/account/exports',
    '/v1/account/exports/link',
    '/v1/account/features',
    '/v1/account/sessions',
    '/v1/account/sessions/end',
    '/v1/account/sessions/end-others',
    '/v1/actions',
    '/v1/content/requests',
    '/v1/content/requests/cancel',
    '/v1/content/requests/retry',
    '/v1/content/requests/{requestId}',
    '/v1/diagnostics/exposures/{exposureId}/evidence',
    '/v1/experience/activate',
    '/v1/experience/exposures/{exposureId}/context',
    '/v1/experience/exposures/{exposureId}/document',
    '/v1/experience/keep/place',
    '/v1/experience/keep/read',
    '/v1/experience/keep/remove',
    '/v1/experience/navigate',
    '/v1/experience/open',
    '/v1/experience/reels/{assetId}/scroll',
    '/v1/experience/resume/read',
    '/v1/feedback/abuse-reports',
    '/v1/feedback/content-errors',
    '/v1/feedback/not-interested',
    '/v1/feedback/not-interested/undo',
    '/v1/matchmaker/opt-in',
    '/v1/matchmaker/opt-in/read',
    '/v1/observations/batch',
    '/v1/observations/recording-batch',
    '/v1/operator/access',
    '/v1/operator/access/history',
    '/v1/operator/access/people',
    '/v1/operator/access/people/find',
    '/v1/operator/access/preview',
    '/v1/operator/access/save',
    '/v1/operator/journeys/{id}',
    '/v1/operator/panels',
    '/v1/operator/reels',
    '/v1/operator/review',
    '/v1/operator/review/{assetId}/{revision}',
    '/v1/operator/review/{assetId}/{revision}/reject',
    '/v1/operator/review/{assetId}/{revision}/release',
    '/v1/play/calls/lock',
    '/v1/play/landmarks/read',
    '/v1/play/orbit/read',
    '/v1/play/results/read',
    '/v1/privacy/clear-exploration',
    '/v1/privacy/clear-exploration/status',
    '/v1/privacy/recording/read',
    '/v1/privacy/recording/set',
    '/v1/quick-answers',
    '/v1/quick-answers/dismiss',
    '/v1/quick-answers/{quickAnswerId}',
    '/v1/saved',
    '/v1/social/content-shares/create',
    '/v1/social/content-shares/list',
    '/v1/social/content-shares/read',
    '/v1/social/content-shares/resolve',
    '/v1/social/content-shares/revoke',
    '/v1/social/friends/accept',
    '/v1/social/friends/block',
    '/v1/social/friends/cancel',
    '/v1/social/friends/decline',
    '/v1/social/friends/page',
    '/v1/social/friends/read',
    '/v1/social/friends/remove',
    '/v1/social/friends/request',
    '/v1/social/friends/unblock',
    '/v1/social/invites',
    '/v1/social/invites/create',
    '/v1/social/invites/resolve',
    '/v1/social/invites/revoke',
    '/v1/social/pairs/read',
    '/v1/social/people/lookup',
    '/v1/social/presence/preference',
    '/v1/social/profile',
    '/v1/social/read-receipts',
    '/v1/social/requests/page',
    '/v1/social/requests/read',
    '/v1/social/typing',
    '/v1/social/visibility',
  ],
};

describe('which feature a route belongs to', () => {
  it('is exactly this for every route', () => {
    const now: Record<string, string[]> = {};
    for (const { path, needs } of routesOf(apiContract, routeFeatures)) {
      const paths = (now[needs.length === 0 ? 'always on' : needs.join(' and ')] ??= []);
      if (!paths.includes(path)) paths.push(path);
    }
    for (const paths of Object.values(now)) paths.sort();
    expect(now).toEqual(EXACTLY);
  });

  it('has an entry for every route of the contract', () => {
    const paths = pathsOf(apiContract);
    expect(paths.length).toBeGreaterThan(150);
    expect(
      routesOf(apiContract, routeFeatures)
        .map(({ path }) => path)
        .sort(),
    ).toEqual(paths.sort());
    for (const path of paths) expect(featuresOfPath(path.replace(/\{[^}]+\}/g, 'x')), path).toBeDefined();
    for (const feature of FEATURE_NAMES)
      expect(
        paths.flatMap((path) => featuresOfPath(path) ?? []),
        feature,
      ).toContain(feature);
  });

  it('fails for a route or a group without an entry', () => {
    const { rooms: _rooms, ...without } = routeFeatures as Record<string, unknown>;
    expect(() => routesOf(apiContract, without)).toThrow('apiContract.rooms.');
    const account = { ...(routeFeatures as { account: object }).account, access: undefined };
    expect(() => routesOf(apiContract, { ...(routeFeatures as object), account })).toThrow(
      'apiContract.account.access',
    );
  });

  it('follows the contract and not the controller', () => {
    expect(featuresOfPath('/v1/social/conversations/send')).toEqual(['talk']);
    expect(featuresOfPath('/v1/social/content-shares/create')).toEqual([]);
    expect(featuresOfPath('/v1/experience/navigate')).toEqual([]);
    expect(featuresOfPath('/v1/experience/region/open')).toEqual(['universe']);
    expect(featuresOfPath('/v1/social/visits/read')).toEqual(['universe']);
    expect(featuresOfPath('/v1/social/threads/send')).toEqual(['threads']);
    expect(featuresOfPath('/v1/rooms/watch/join')).toEqual(['rooms', 'reels']);
    expect(featuresOfPath('/v1/matchmaker/opt-in')).toEqual([]);
    expect(featuresOfPath('/v1/matchmaker/invites/read')).toEqual(['rooms']);
    expect(featuresOfPath('/v1/media/grants')).toEqual(['reels']);
    expect(featuresOfPath('/v1/account/access')).toEqual([]);
    expect(featuresOfPath('/v1/operator/access/save')).toEqual([]);
  });

  it('reads a path as Express does', () => {
    expect(featuresOfPath('/V1/Rooms/List/')).toEqual(['rooms']);
    expect(featuresOfPath('/v1/rooms/list/more')).toBeUndefined();
    expect(featuresOfPath('/v1/experience/exposures/0199/document')).toEqual([]);
    expect(featuresOfPath('/')).toBeUndefined();
  });
});
