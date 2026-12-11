import { describe, expect, it } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import { createAccountScope, memoryStore } from './account-scope';
import { readFacetScrolls } from './universe-facet-scrolls';

/** Authored protocol fixtures only. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'facet@fixture.test' };
const regionId = id(20);

function scopeReplying(respond: (request: Request) => Response | Promise<Response>) {
  return createAccountScope({
    account,
    baseUrl: 'https://facet.fixture.test',
    store: memoryStore(),
    authorization: () => undefined,
    fetch: async (request) => respond(request),
  });
}
const body = (overrides: Record<string, unknown> = {}) => ({
  version: 'universe-facet-scrolls.v1',
  universeId: account.universeId,
  privacyEpoch: 1,
  personalWatermark: 12,
  geography: { revision: 4, structureRevision: 4, activityRevision: 0 },
  regionId,
  status: 'ready',
  scrolls: [
    { assetId: id(30), title: 'Why the tilt matters' },
    { assetId: id(31), title: 'Two hemispheres, two seasons' },
  ],
  more: true,
  ...overrides,
});
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

describe('readFacetScrolls (#977)', () => {
  it('asks the facet Scrolls route for one region and returns the Scrolls and the yes or no', async () => {
    const asked: { url: string; text: string }[] = [];
    const scope = scopeReplying(async (request) => {
      asked.push({ url: new URL(request.url).pathname, text: await request.text() });
      return json(body());
    });
    expect(await readFacetScrolls(scope, { regionId })).toEqual({
      status: 'ready',
      scrolls: body().scrolls,
      more: true,
    });
    expect(asked).toEqual([
      {
        url: '/v1/universe/region/scrolls/read',
        text: JSON.stringify({ version: 'universe-facet-scrolls.v1', regionId }),
      },
    ]);
  });

  it('says nothing read yet and nothing more is ready, never an error', async () => {
    const scope = scopeReplying(() => json(body({ scrolls: [], more: false })));
    expect(await readFacetScrolls(scope, { regionId })).toEqual({ status: 'ready', scrolls: [], more: false });
  });

  it('passes a gap the server names as temporarily unavailable', async () => {
    const gap = { status: 'unavailable', reason: 'temporarily_unavailable' };
    const { scrolls: _scrolls, more: _more, ...rest } = body();
    const scope = scopeReplying(() => json({ ...rest, ...gap }));
    expect(await readFacetScrolls(scope, { regionId })).toEqual({
      status: 'unavailable',
      reason: 'temporarily_unavailable',
    });
  });

  it('refuses a reply for another universe, epoch or region', async () => {
    for (const change of [{ universeId: id(3) }, { privacyEpoch: 2 }, { regionId: id(21) }])
      expect(
        await readFacetScrolls(
          scopeReplying(() => json(body(change))),
          { regionId },
        ),
      ).toEqual({
        status: 'unavailable',
        reason: 'invalid',
      });
  });

  it('refuses a reply that carries a count or a title of unread Scrolls', async () => {
    for (const extra of [{ unreadCount: 2 }, { total: 5 }, { unread: [{ assetId: id(32), title: 'Hidden' }] }])
      expect(
        await readFacetScrolls(
          scopeReplying(() => json(body(extra))),
          { regionId },
        ),
      ).toEqual({
        status: 'unavailable',
        reason: 'invalid',
      });
  });

  it('maps a region that is not the person’s own, authority, server and network failures to typed outcomes', async () => {
    const missing = scopeReplying(() => json(problemDetails('NOT_FOUND'), 404));
    expect(await readFacetScrolls(missing, { regionId })).toEqual({ status: 'unavailable', reason: 'not_found' });
    const authority = scopeReplying(() => json(problemDetails('UNIVERSE_UNAVAILABLE'), 403));
    expect(await readFacetScrolls(authority, { regionId })).toEqual({ status: 'unavailable', reason: 'authority' });
    const offline = scopeReplying(() => {
      throw new TypeError('offline');
    });
    expect(await readFacetScrolls(offline, { regionId })).toEqual({ status: 'unavailable', reason: 'network' });
  });

  it('asks nothing of a scope that has ended', async () => {
    let asked = 0;
    const scope = scopeReplying(() => {
      asked += 1;
      return json(body());
    });
    scope.end();
    expect(await readFacetScrolls(scope, { regionId })).toEqual({ status: 'unavailable', reason: 'authority' });
    expect(asked).toBe(0);
  });
});
