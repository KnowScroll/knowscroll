import { describe, expect, it } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import { createAccountScope, memoryStore } from './account-scope';
import { claimGalaxyMoment, finishGalaxyMoment, readGalaxyMoments } from './galaxy-moment';

/** Authored protocol fixtures only. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'moments@fixture.test' };
const at = '2026-12-12T10:00:00.000Z';
const scopeBody = { universeId: account.universeId, privacyEpoch: 1 };

function scopeReplying(respond: (request: Request) => Response | Promise<Response>) {
  return createAccountScope({
    account,
    baseUrl: 'https://moments.fixture.test',
    store: memoryStore(),
    authorization: () => undefined,
    fetch: async (request) => respond(request),
  });
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const problem = (code: Parameters<typeof problemDetails>[0]) =>
  new Response(JSON.stringify(problemDetails(code)), {
    status: problemDetails(code).status,
    headers: { 'content-type': 'application/problem+json' },
  });
const read = {
  version: 'galaxy-moment.v1',
  readId: id(10),
  scope: scopeBody,
  recordedAt: at,
  awaiting: [{ systemId: id(11), formedAt: at }],
};
const claimed = {
  version: 'galaxy-moment.v1',
  scope: scopeBody,
  systemId: id(11),
  recordedAt: at,
  outcome: 'claimed',
  claimId: id(12),
  claimedAt: at,
  expiresAt: '2026-12-12T10:00:30.000Z',
  replayed: false,
};
const finished = {
  version: 'galaxy-moment.v1',
  scope: scopeBody,
  systemId: id(11),
  claimId: id(12),
  recordedAt: at,
  requestedDisposition: 'shown',
  disposition: 'shown',
  outcome: 'recorded',
};

describe('the galaxy moment calls (#982)', () => {
  it('reads, claims and finishes through the three routes with the version and nothing else', async () => {
    const asked: { path: string; text: string }[] = [];
    const answers = [read, claimed, finished];
    const scope = scopeReplying(async (request) => {
      asked.push({ path: new URL(request.url).pathname, text: await request.text() });
      return json(answers.shift());
    });
    expect(await readGalaxyMoments(scope, id(10))).toEqual({ status: 'ready', value: read });
    expect(await claimGalaxyMoment(scope, { systemId: id(11), deviceToken: id(13) })).toEqual({
      status: 'ready',
      value: claimed,
    });
    expect(
      await finishGalaxyMoment(scope, { systemId: id(11), claimId: id(12), deviceToken: id(13), disposition: 'shown' }),
    ).toEqual({ status: 'ready', value: finished });
    expect(asked.map((call) => call.path)).toEqual([
      '/v1/universe/galaxy-moments/read',
      '/v1/universe/galaxy-moments/claim',
      '/v1/universe/galaxy-moments/finish',
    ]);
    expect(JSON.parse(asked[1]!.text)).toEqual({ version: 'galaxy-moment.v1', systemId: id(11), deviceToken: id(13) });
  });

  it('never returns an answer made for another universe or an earlier epoch', async () => {
    for (const other of [
      { ...scopeBody, universeId: id(99) },
      { ...scopeBody, privacyEpoch: 2 },
    ]) {
      const scope = scopeReplying(() => json({ ...read, scope: other }));
      expect(await readGalaxyMoments(scope, id(10))).toEqual({ status: 'unavailable', reason: 'invalid' });
    }
  });

  it('names a finish by a device that no longer holds the moment a conflict, and an authority change an authority failure', async () => {
    const finish = { systemId: id(11), claimId: id(12), deviceToken: id(13), disposition: 'shown' as const };
    expect(
      await finishGalaxyMoment(
        scopeReplying(() => problem('CONFLICT')),
        finish,
      ),
    ).toEqual({
      status: 'unavailable',
      reason: 'conflict',
    });
    expect(
      await finishGalaxyMoment(
        scopeReplying(() => problem('PRIVACY_EPOCH_CHANGED')),
        finish,
      ),
    ).toEqual({
      status: 'unavailable',
      reason: 'authority',
    });
  });

  it('reports a network failure and a malformed answer as typed outcomes', async () => {
    const down = scopeReplying(() => Promise.reject(new TypeError('offline')));
    expect(await readGalaxyMoments(down, id(10))).toEqual({ status: 'unavailable', reason: 'network' });
    const odd = scopeReplying(() => json({ nonsense: true }));
    expect(await readGalaxyMoments(odd, id(10))).toEqual({ status: 'unavailable', reason: 'invalid' });
  });
});
