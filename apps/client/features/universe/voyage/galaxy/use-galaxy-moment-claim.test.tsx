import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import { useGalaxyMomentClaim } from './use-galaxy-moment-claim';

// The native UUID is replaced only in these authored fixtures.
jest.mock('../../../../platform/command-id', () => {
  let n = 70000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}` };
});

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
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
function device(options: {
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
afterEach(() => scopes.splice(0).forEach((scope) => scope.end()));

const mount = (scope: AccountScope, options: { own?: boolean; drawable?: string[]; reducedMotion?: boolean } = {}) =>
  renderHook(
    (props: { own: boolean; drawable: string[]; reducedMotion: boolean }) => useGalaxyMomentClaim({ scope, ...props }),
    { initialProps: { own: true, drawable: [id(11)], reducedMotion: false, ...options } },
  );

describe('the moment a star becomes a galaxy, on this device', () => {
  it('reads, claims the first drawable galaxy, plays it, and finishes it shown', async () => {
    const server = device({ waiting: [21, 11] });
    const view = await mount(server.scope, { drawable: [id(11)] });
    await waitFor(() => expect(view.result.current.playing).toEqual({ systemId: id(11) }));
    expect(server.paths()).toEqual(['read', 'claim']);
    expect(server.calls[1]!.body).toMatchObject({ systemId: id(11) });
    await act(() => {
      view.result.current.finish('shown');
    });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ systemId: id(11), claimId: id(900), disposition: 'shown' });
    expect(view.result.current.playing).toBeNull();
    // Told twice, it is sent once.
    await act(() => {
      view.result.current.finish('shown');
    });
    expect(server.paths()).toHaveLength(3);
  });

  it('finishes it skipped on a skip', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('skipped');
    });
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
  });

  it('sends the same device token with the claim and the finish, and keeps it for the next visit', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await act(() => {
      view.result.current.finish('shown');
    });
    await waitFor(() => expect(server.paths()).toHaveLength(3));
    const token = server.calls[1]!.body['deviceToken'];
    expect(server.calls[2]!.body['deviceToken']).toBe(token);
    expect(server.scope.storage.get('galaxy-moment.device.v1')).toBe(token);
  });

  it('plays nothing when another device holds the claim, and finishes nothing', async () => {
    const server = device({ claim: 'already_claimed' });
    const view = await mount(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim']));
    expect(view.result.current.playing).toBeNull();
    await act(() => {
      view.result.current.finish('shown');
    });
    expect(server.paths()).toEqual(['read', 'claim']);
  });

  it('plays nothing when the moment was already shown, nothing waits, or the read failed', async () => {
    for (const options of [{ claim: 'finished' as const }, { waiting: [] }, { failRead: true }]) {
      const server = device(options);
      const view = await mount(server.scope);
      await waitFor(() => expect(server.paths().length).toBeGreaterThan(0));
      await act(() => Promise.resolve());
      expect(view.result.current.playing).toBeNull();
      expect(server.paths()).not.toContain('finish');
      await view.unmount();
    }
  });

  it('never claims for a galaxy the stage does not draw', async () => {
    const server = device({ waiting: [11] });
    const view = await mount(server.scope, { drawable: [id(99)] });
    await waitFor(() => expect(server.paths()).toEqual(['read']));
    expect(view.result.current.playing).toBeNull();
  });

  it('asks nothing in a friend’s Universe, or when no galaxy is drawn', async () => {
    const server = device({});
    await mount(server.scope, { own: false });
    await mount(server.scope, { drawable: [] });
    await act(() => Promise.resolve());
    expect(server.calls).toEqual([]);
  });

  it('under reduced motion claims, plays nothing, and finishes it shown at once', async () => {
    const server = device({});
    const view = await mount(server.scope, { reducedMotion: true });
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim', 'finish']));
    expect(server.calls[2]!.body).toMatchObject({ disposition: 'shown' });
    expect(view.result.current.playing).toBeNull();
  });

  it('finishes it skipped when the person leaves while it plays', async () => {
    const server = device({});
    const view = await mount(server.scope);
    await waitFor(() => expect(view.result.current.playing).not.toBeNull());
    await view.unmount();
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
  });

  it('claims nothing when the person leaves before the read comes back', async () => {
    const server = device({ gate: 'read' });
    const view = await mount(server.scope);
    await view.unmount();
    server.open.read();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.paths()).toEqual(['read']);
  });

  it('finishes it skipped when the person leaves before the claim comes back', async () => {
    const server = device({ gate: 'claim' });
    const view = await mount(server.scope);
    await waitFor(() => expect(server.paths()).toEqual(['read', 'claim']));
    await view.unmount();
    server.open.claim();
    await waitFor(() => expect(server.calls[2]?.body).toMatchObject({ disposition: 'skipped' }));
  });

  it('plays nothing once its scope has ended', async () => {
    const server = device({});
    server.scope.end();
    const view = await mount(server.scope);
    await act(() => Promise.resolve());
    expect(server.calls).toEqual([]);
    expect(view.result.current.playing).toBeNull();
  });
});
