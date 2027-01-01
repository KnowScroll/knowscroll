import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { byFeature, type FeatureName } from '@knowscroll/contracts';
import type { ReadStanding } from '@knowscroll/backend/modules/access';
import type { AuthenticatedCallers, Caller } from './callers.js';
import { admittedCaller, mountGuards, requiresScope, scopeGuard } from './scope-guard.js';

const caller: Caller = {
  accountId: '0199a000-0000-7000-8000-00000000000a',
  universeId: '0199a000-0000-7000-8000-0000000000aa',
  privacyEpoch: 3,
  sessionId: '0199a000-0000-7000-8000-0000000000a1',
  credential: 'cookie',
};
const claim = `${caller.accountId}:3`;

function callers(resolve: () => Promise<Caller | undefined>): AuthenticatedCallers & { calls: number } {
  const fake = {
    calls: 0,
    resolve: () => {
      fake.calls += 1;
      return resolve();
    },
    sessionValid: () => Promise.resolve(true),
  };
  return fake;
}

async function run(
  guard: ReturnType<typeof scopeGuard>,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ request: Request; status?: number; body?: { code?: string }; next: boolean }> {
  const request = { path, headers } as unknown as Request;
  const sent: { status?: number; body?: string } = {};
  const response = {
    status(code: number) {
      sent.status = code;
      return response;
    },
    setHeader() {
      return response;
    },
    removeHeader() {
      return response;
    },
    end(body: string) {
      sent.body = body;
    },
  };
  let nextCalled = false;
  const next: NextFunction = () => {
    nextCalled = true;
  };
  await guard(request, response as unknown as Response, next);
  return {
    request,
    next: nextCalled,
    ...(sent.status === undefined ? {} : { status: sent.status }),
    ...(sent.body === undefined ? {} : { body: JSON.parse(sent.body) as { code?: string } }),
  };
}

describe('the scope guard (re-review N3)', () => {
  it('covers every /v1 path, whatever its case, and only the reviewed opt-outs', () => {
    for (const path of ['/v1/saved', '/v1/actions', '/V1/Saved', '/v1/saved/', '/v1/anything/new', '/v1'])
      expect(requiresScope(path), path).toBe(true);
    for (const path of ['/auth/session', '/auth/redeem', '/health', '/socket.io/', '/v10/x', '/s/abc'])
      expect(requiresScope(path), path).toBe(false);
    expect(requiresScope('/v1/share/abc', ['/v1/share/{id}'])).toBe(false);
    expect(requiresScope('/v1/share/abc/more', ['/v1/share/{id}'])).toBe(true);
  });

  it('refuses without a caller (401) and with a missing or other claim (409), before any handler', async () => {
    const none = scopeGuard({ callers: callers(() => Promise.resolve(undefined)), logEvent: () => undefined });
    expect(await run(none, '/v1/saved', { 'x-ks-scope': claim })).toMatchObject({
      status: 401,
      body: { code: 'UNAUTHENTICATED' },
      next: false,
    });
    const guard = scopeGuard({ callers: callers(() => Promise.resolve(caller)), logEvent: () => undefined });
    const claims: Record<string, string>[] = [
      {},
      { 'x-ks-scope': `${caller.accountId}:2` },
      { 'x-ks-scope': `x${claim}` },
    ];
    for (const headers of claims)
      expect(await run(guard, '/v1/actions', headers)).toMatchObject({
        status: 409,
        body: { code: 'SCOPE_MISMATCH' },
        next: false,
      });
  });

  it('admits a matching claim and hands the caller to the handler; other routes pass untouched', async () => {
    const fake = callers(() => Promise.resolve(caller));
    const guard = scopeGuard({ callers: fake, logEvent: () => undefined });
    const admittedRun = await run(guard, '/v1/saved', { 'x-ks-scope': claim });
    expect(admittedRun.next).toBe(true);
    expect(admittedCaller(admittedRun.request)).toBe(caller);
    const before = fake.calls;
    const health = await run(guard, '/health');
    expect(health.next).toBe(true);
    expect(fake.calls).toBe(before);
    expect(() => admittedCaller(health.request)).toThrow('without the scope guard');
  });

  it('answers a retryable database failure as 503, like a handler would', async () => {
    const busy = Object.assign(new Error('lock timeout'), { code: '55P03' });
    const guard = scopeGuard({ callers: callers(() => Promise.reject(busy)), logEvent: () => undefined });
    expect(await run(guard, '/v1/saved', { 'x-ks-scope': claim })).toMatchObject({
      status: 503,
      body: { code: 'SERVICE_UNAVAILABLE' },
      next: false,
    });
  });
});

describe('the feature gate (D-522)', () => {
  const without = (...missing: FeatureName[]): ReadStanding & { asked: number } => {
    const read = Object.assign(
      () => {
        read.asked += 1;
        return Promise.resolve({
          admin: false,
          features: byFeature((feature) => (missing.includes(feature) ? 'coming' : 'on')),
        });
      },
      { asked: 0 },
    );
    return read;
  };
  /** Everything `main.ts` mounts. */
  const through = (readStanding: ReadStanding): ReturnType<typeof scopeGuard> => {
    const mounted: ReturnType<typeof scopeGuard>[] = [];
    mountGuards(
      { use: (middleware) => mounted.push(middleware) },
      { callers: callers(() => Promise.resolve(caller)), readStanding, logEvent: () => undefined },
    );
    return async (request, response, next) => {
      let goesOn = true;
      for (const middleware of mounted) {
        if (!goesOn) return;
        goesOn = false;
        await middleware(request, response, () => {
          goesOn = true;
        });
      }
      if (goesOn) next();
    };
  };
  const headers = { 'x-ks-scope': claim };

  it.each([
    ['reels', '/v1/media/grants'],
    ['universe', '/v1/universe/geography/read'],
    ['talk', '/v1/social/conversations/inbox'],
    ['threads', '/v1/social/threads/inbox'],
    ['rooms', '/v1/rooms/list'],
  ] as const)(
    'answers the 404 of an unknown route without %s, and lets everybody else through',
    async (feature, path) => {
      expect(await run(through(without(feature)), path, headers)).toMatchObject({
        status: 404,
        body: { code: 'NOT_FOUND' },
        next: false,
      });
      expect(await run(through(without()), path, headers)).toMatchObject({ next: true });
    },
  );

  it('wants every feature of a route that needs two', async () => {
    for (const missing of ['rooms', 'reels'] as const)
      expect(await run(through(without(missing)), '/v1/rooms/watch/join', headers), missing).toMatchObject({
        status: 404,
        next: false,
      });
    expect((await run(through(without()), '/v1/rooms/watch/join', headers)).next).toBe(true);
  });

  it('lets everybody through to a route that is always on, and has asked by then', async () => {
    const nothing = without('reels', 'universe', 'talk', 'threads', 'rooms');
    for (const path of [
      '/v1/experience/navigate',
      '/v1/social/content-shares/create',
      '/v1/saved',
      '/v1/account/access',
    ])
      expect((await run(through(nothing), path, headers)).next, path).toBe(true);
    expect(nothing.asked).toBe(4);
    // Nobody is admitted to a route without a scope, so there is nobody to ask for.
    await run(through(nothing), '/health');
    expect(nothing.asked).toBe(4);
  });

  it('never guesses: an unreadable answer is the error the guard gives', async () => {
    const broken: ReadStanding = () => Promise.reject(new Error('CI: unreadable'));
    expect(await run(through(broken), '/v1/rooms/list', headers)).toMatchObject({
      status: 500,
      body: { code: 'INTERNAL' },
      next: false,
    });
    // A route that needs no feature does not wait for the answer.
    expect((await run(through(broken), '/v1/saved', headers)).next).toBe(true);
    // Whoever is not admitted is told that, and nothing about features.
    expect(await run(through(broken), '/v1/rooms/list')).toMatchObject({ status: 409 });
  });
});
