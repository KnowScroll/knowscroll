import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { AccountAccessSchema, byFeature } from '@knowscroll/contracts';
import type { ReadStanding, SaveAccess } from '@knowscroll/backend/modules/access';
import type { MayOpen } from '@knowscroll/backend/modules/operator';
import type { Caller } from './callers.js';
import { AccessController } from './access.controller.js';
import { scopeGuard } from './scope-guard.js';

const accountId = '0199a000-0000-7000-8000-000000000002';
const universeId = '0199a000-0000-7000-8000-000000000001';
const caller: Caller = { accountId, universeId, privacyEpoch: 1, sessionId: universeId, credential: 'cookie' };
const edit = {
  kind: 'changes' as const,
  changes: [{ thing: 'feature_everybody' as const, feature: 'talk' as const, to: false }],
};

async function admittedRequest(): Promise<Request> {
  const request = { path: '/v1/operator/access', headers: { 'x-ks-scope': `${accountId}:1` } } as unknown as Request;
  await scopeGuard({
    callers: { resolve: () => Promise.resolve(caller), sessionValid: () => Promise.resolve(true) },
    logEvent: () => undefined,
  })(request, {} as Response, () => undefined);
  return request;
}

/** `operator`: the server lists the address of the account, as dev does for every test account (the rule is `makeMayOpen`'s). */
function wired(person: { readonly admin: boolean; readonly operator?: boolean }) {
  const read = { overview: vi.fn(), groupPeople: vi.fn(), find: vi.fn(), history: vi.fn(), named: vi.fn() };
  const saved = { look: vi.fn<SaveAccess['look']>(), save: vi.fn<SaveAccess['save']>() };
  const readStanding: ReadStanding = () =>
    Promise.resolve({ admin: person.admin, features: byFeature((name) => (name === 'rooms' ? 'coming' : 'on')) });
  const mayOpen: MayOpen = (_accountId, door) =>
    Promise.resolve(person.admin || (door === 'operator_screens' && person.operator === true));
  const controller = new AccessController(() => undefined, readStanding, mayOpen, read, saved);
  return { controller, asked: [...Object.values(read), saved.look, saved.save], saved };
}

const panelRoutes = (controller: AccessController, request: Request) => [
  () => call(controller.overviewRoute(request), undefined),
  () => call(controller.peopleRoute(request), { groupId: 'admin', words: '', after: null, limit: 20 }),
  () => call(controller.findRoute(request), { who: '@somebody' }),
  () => call(controller.historyRoute(request), { before: null, limit: 20 }),
  () => call(controller.previewRoute(request), { seenRevision: 1, edit }),
  () => call(controller.saveRoute(request), { seenRevision: 1, edit }),
  () => call(controller.saveRoute(request), { nonsense: true } as never),
];

describe('the routes of feature control', () => {
  it.each([
    ['a normal account', { admin: false }],
    ['a test account of dev, which the server lists as an operator', { admin: false, operator: true }],
  ])('answer %s with not found on every panel route, whatever they sent, and read nothing', async (_who, person) => {
    const { controller, asked } = wired(person);
    const request = await admittedRequest();
    for (const route of panelRoutes(controller, request))
      await expect(route()).rejects.toMatchObject({ code: 'NOT_FOUND' });
    for (const port of asked) expect(port).not.toHaveBeenCalled();
  });

  it('save in the name of the signed-in admin, from the revision they saw', async () => {
    const { controller, saved } = wired({ admin: true });
    saved.save.mockResolvedValue({ status: 'refused', refusal: { reason: 'nothing_to_change' } } as never);
    await call(controller.saveRoute(await admittedRequest()), { seenRevision: 7, edit });
    expect(saved.save).toHaveBeenCalledExactlyOnceWith({ kind: 'admin', accountId, seenRevision: 7 }, edit);
  });

  it('answer an admin who was taken out meanwhile with not found', async () => {
    const { controller, saved } = wired({ admin: true });
    saved.save.mockResolvedValue({ status: 'not_admin' });
    await expect(call(controller.saveRoute(await admittedRequest()), { seenRevision: 7, edit })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('tell everybody what they may use themselves', async () => {
    const { controller } = wired({ admin: false });
    const answer = await call(controller.ownRoute(await admittedRequest()), undefined);
    expect(AccountAccessSchema.parse(answer)).toMatchObject({
      version: 'account-access.v1',
      admin: false,
      features: { talk: 'on', rooms: 'coming' },
    });
  });
});
