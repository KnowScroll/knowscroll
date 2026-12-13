import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type {
  MatchmakerInviteUseCases,
  MatchmakerOptInUseCases,
  MatchmakerRefusal,
} from '@knowscroll/backend/modules/matchmaker';
import { MatchmakerController } from './matchmaker.controller.js';
import { scopeGuard } from './scope-guard.js';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const accountId = id(1),
  universeId = id(2);
const scope = { accountId, privacyEpoch: 2 };
const authority = { universeId, privacyEpoch: 2, actor: { kind: 'account' as const, accountId } };
const view = { version: 'matchmaker.v1' as const, scope, enabled: false, notifyOnMatch: true, profileClaimed: true };

async function admitted() {
  const request = {
    path: '/v1/matchmaker/opt-in/read',
    headers: { 'x-ks-scope': `${accountId}:2` },
  } as unknown as Request;
  const next = vi.fn();
  await scopeGuard({
    callers: {
      resolve: () => Promise.resolve({ ...scope, universeId, sessionId: id(6), credential: 'bearer' }),
      sessionValid: () => Promise.resolve(true),
    },
    logEvent: () => undefined,
  })(request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

const refused = (code: MatchmakerRefusal) => Promise.resolve({ kind: 'refused' as const, code });
const noInvites: MatchmakerInviteUseCases = {
  read: () => refused('unavailable'),
  answer: () => refused('unavailable'),
};

describe('MatchmakerController', () => {
  it('hands each route the caller’s authority and the unparsed body, and returns the use case’s answer', async () => {
    const read = vi.fn<MatchmakerOptInUseCases['read']>(() => Promise.resolve({ kind: 'ok', value: view }));
    const set = vi.fn<MatchmakerOptInUseCases['set']>(() =>
      Promise.resolve({ kind: 'ok', value: { ...view, enabled: true } }),
    );
    const controller = new MatchmakerController({ read, set }, noInvites);
    const request = await admitted();
    const readBody = { version: 'matchmaker.v1' as const };
    expect(await call(controller.readOptInRoute(request), readBody)).toMatchObject({ enabled: false });
    expect(read).toHaveBeenCalledExactlyOnceWith(authority, readBody);
    const setBody = { version: 'matchmaker.v1' as const, enabled: true };
    expect(await call(controller.setOptInRoute(request), setBody)).toMatchObject({ enabled: true });
    expect(set).toHaveBeenCalledExactlyOnceWith(authority, setBody);
  });

  it('answers a refusal as one of Social’s closed problems; only a missing profile is told apart', async () => {
    const request = await admitted();
    const answer = async (code: MatchmakerRefusal) =>
      call(
        new MatchmakerController({ read: () => refused(code), set: () => refused(code) }, noInvites).setOptInRoute(
          request,
        ),
        {
          version: 'matchmaker.v1',
          enabled: true,
        },
      ).catch((error: unknown) => error);
    expect(await answer('invalid_input')).toMatchObject({ status: problemDetails('INVALID_REQUEST').status });
    expect(await answer('unavailable')).toMatchObject({ status: problemDetails('SHARING_UNAVAILABLE').status });
    expect(await answer('profile_required')).toMatchObject({ status: problemDetails('UNPROCESSABLE_REQUEST').status });
    expect(await answer('limit_reached')).toMatchObject({ status: problemDetails('UNPROCESSABLE_REQUEST').status });
  });

  it('hands the invitation routes the caller’s authority and the unparsed body', async () => {
    const read = vi.fn<MatchmakerInviteUseCases['read']>(() =>
      Promise.resolve({ kind: 'ok', value: { version: 'matchmaker.v1', scope, invites: [] } }),
    );
    const answer = vi.fn<MatchmakerInviteUseCases['answer']>(() =>
      Promise.resolve({
        kind: 'ok',
        value: { version: 'matchmaker.v1', scope, inviteId: id(7), answer: 'yes', joined: false },
      }),
    );
    const controller = new MatchmakerController(
      { read: () => refused('unavailable'), set: () => refused('unavailable') },
      { read, answer },
    );
    const request = await admitted();
    const readBody = { version: 'matchmaker.v1' as const };
    expect(await call(controller.readInvitesRoute(request), readBody)).toMatchObject({ invites: [] });
    expect(read).toHaveBeenCalledExactlyOnceWith(authority, readBody);
    const answerBody = { version: 'matchmaker.v1' as const, inviteId: id(7), answer: 'yes' as const };
    expect(await call(controller.answerInviteRoute(request), answerBody)).toMatchObject({ joined: false });
    expect(answer).toHaveBeenCalledExactlyOnceWith(authority, answerBody);
  });
});
