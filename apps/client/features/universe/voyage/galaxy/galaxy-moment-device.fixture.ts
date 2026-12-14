import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';

/**
 * The moment's server as client-core sees it, for the tests of the device side and of the stage's hook-in (authored for the
 * tests, never product data).
 */
export const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const account = { accountId: id(1), universeId: id(2), privacyEpoch: 1, email: 'moments@fixture.test' };
const at = '2026-12-12T10:00:00.000Z';

interface Call {
  readonly path: string;
  readonly body: Record<string, unknown>;
}

/**
 * The server as client-core sees it: `waiting` galaxies in the order they formed; `claim` says what a claim answers; every
 * call is recorded. A finished moment is answered `recorded`.
 */
export function device(options: {
  waiting?: number[];
  claim?: 'claimed' | 'already_claimed' | 'finished' | 'unavailable';
  failRead?: boolean;
  /** Held back until `release.read()` or `release.claim()` is called. */
  gate?: 'read' | 'claim';
}) {
  const { waiting = [11], claim = 'claimed', failRead = false, gate } = options;
  const open = { read: () => {}, claim: () => {} };
  const held = {
    read: gate === 'read' ? new Promise<void>((resolve) => (open.read = resolve)) : undefined,
    claim: gate === 'claim' ? new Promise<void>((resolve) => (open.claim = resolve)) : undefined,
  };
  const calls: Call[] = [];
  const scope = createAccountScope({
    account,
    store: memoryStore(),
    authorization: () => undefined,
    baseUrl: 'https://moments.fixture.test',
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const body = (await request.json()) as Record<string, unknown>;
      calls.push({ path, body });
      const scopeBody = { universeId: account.universeId, privacyEpoch: 1 };
      let value: unknown;
      if (path.endsWith('/read')) {
        await held.read;
        if (failRead) throw new TypeError('Authored lost read');
        value = {
          version: 'galaxy-moment.v1',
          readId: body['readId'],
          scope: scopeBody,
          recordedAt: at,
          awaiting: waiting.map((system) => ({ systemId: id(system), formedAt: at })),
        };
      } else if (path.endsWith('/claim')) {
        await held.claim;
        value = {
          version: 'galaxy-moment.v1',
          scope: scopeBody,
          systemId: body['systemId'],
          recordedAt: at,
          ...(claim === 'claimed'
            ? {
                outcome: 'claimed',
                claimId: id(900),
                claimedAt: at,
                expiresAt: '2026-12-12T10:00:30.000Z',
                replayed: false,
              }
            : { outcome: 'not_claimed', reason: claim }),
        };
      } else
        value = {
          version: 'galaxy-moment.v1',
          scope: scopeBody,
          systemId: body['systemId'],
          claimId: body['claimId'],
          recordedAt: at,
          requestedDisposition: body['disposition'],
          disposition: body['disposition'],
          outcome: 'recorded',
        };
      return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    },
  });
  scopes.push(scope);
  return { scope, calls, open, paths: () => calls.map((call) => call.path.split('/').pop()) };
}

const scopes: AccountScope[] = [];
/** Ends every scope `device` made: the tests call it after each one. */
export const endDeviceScopes = (): void => scopes.splice(0).forEach((scope) => scope.end());
