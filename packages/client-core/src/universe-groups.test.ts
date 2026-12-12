import { describe, expect, it } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import { createAccountScope, memoryStore } from './account-scope';
import { readPlaceGroups } from './universe-groups';

/** Authored protocol fixtures only. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'groups@fixture.test' };

function scopeReplying(respond: (request: Request) => Response | Promise<Response>) {
  return createAccountScope({
    account,
    baseUrl: 'https://groups.fixture.test',
    store: memoryStore(),
    authorization: () => undefined,
    fetch: async (request) => respond(request),
  });
}
const body = (overrides: Record<string, unknown> = {}) => ({
  version: 'universe-place-groups.v2',
  universeId: account.universeId,
  privacyEpoch: 1,
  personalWatermark: 12,
  geography: { revision: 4, structureRevision: 4, activityRevision: 0 },
  superclusters: [{ id: id(10), name: 'Living things' }],
  clusters: [{ id: id(11), name: 'Seasons and weather', superclusterId: id(10) }],
  stars: [{ systemId: id(12), clusterId: id(11) }],
  galaxies: [],
  ...overrides,
});
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

describe('readPlaceGroups (#871)', () => {
  it('asks the groups route for version 2 and returns the groups unchanged', async () => {
    const asked: { url: string; text: string }[] = [];
    const scope = scopeReplying(async (request) => {
      asked.push({ url: new URL(request.url).pathname, text: await request.text() });
      return json(body());
    });
    expect(await readPlaceGroups(scope)).toEqual({ status: 'ready', groups: body() });
    expect(asked).toEqual([{ url: '/v1/universe/places/groups/read', text: '{"version":"universe-place-groups.v2"}' }]);
  });

  it('parses the galaxies the answer names', async () => {
    const galaxies = [{ systemId: id(12), formedAt: '2026-12-12T10:00:00.000Z' }];
    const scope = scopeReplying(() => json(body({ galaxies })));
    expect(await readPlaceGroups(scope)).toEqual({ status: 'ready', groups: body({ galaxies }) });
  });

  it('refuses an answer of version 1, which holds no galaxies list', async () => {
    const { galaxies: _none, ...old } = body({ version: 'universe-place-groups.v1' });
    const scope = scopeReplying(() => json(old));
    expect(await readPlaceGroups(scope)).toEqual({ status: 'unavailable', reason: 'invalid' });
  });

  it('says an empty answer is ready, never an error', async () => {
    const empty = { superclusters: [], clusters: [], stars: [] };
    const scope = scopeReplying(() => json(body(empty)));
    expect(await readPlaceGroups(scope)).toEqual({ status: 'ready', groups: body(empty) });
  });

  it('refuses a reply for another universe or epoch', async () => {
    const other = scopeReplying(() => json(body({ universeId: id(3) })));
    expect(await readPlaceGroups(other)).toEqual({ status: 'unavailable', reason: 'invalid' });
    const stale = scopeReplying(() => json(body({ privacyEpoch: 2 })));
    expect(await readPlaceGroups(stale)).toEqual({ status: 'unavailable', reason: 'invalid' });
  });

  it('refuses a reply that does not hold together', async () => {
    const orphan = scopeReplying(() => json(body({ stars: [{ systemId: id(12), clusterId: id(99) }] })));
    expect(await readPlaceGroups(orphan)).toEqual({ status: 'unavailable', reason: 'invalid' });
    const extra = scopeReplying(() => json(body({ score: 1 })));
    expect(await readPlaceGroups(extra)).toEqual({ status: 'unavailable', reason: 'invalid' });
  });

  it('maps authority, server and network failures to typed outcomes', async () => {
    const authority = scopeReplying(() => json(problemDetails('UNIVERSE_UNAVAILABLE'), 403));
    expect(await readPlaceGroups(authority)).toEqual({ status: 'unavailable', reason: 'authority' });
    const server = scopeReplying(() => json(problemDetails('NOT_FOUND'), 404));
    expect((await readPlaceGroups(server)).status).toBe('unavailable');
    const offline = scopeReplying(() => {
      throw new TypeError('offline');
    });
    expect(await readPlaceGroups(offline)).toEqual({ status: 'unavailable', reason: 'network' });
  });

  it('asks nothing of a scope that has ended', async () => {
    let asked = 0;
    const scope = scopeReplying(() => {
      asked += 1;
      return json(body());
    });
    scope.end();
    expect(await readPlaceGroups(scope)).toEqual({ status: 'unavailable', reason: 'authority' });
    expect(asked).toBe(0);
  });
});
