import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { problemDetails } from '@knowscroll/contracts';
import type { NoticeRefusal, NoticeUseCases } from '@knowscroll/backend/modules/notices';
import { NoticesController } from './notices.controller.js';
import { scopeGuard } from './scope-guard.js';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const accountId = id(1),
  universeId = id(2),
  roomId = id(3),
  readId = id(4);
const scope = { accountId, privacyEpoch: 2 };
const authority = { universeId, privacyEpoch: 2, actor: { kind: 'account' as const, accountId } };

async function admitted() {
  const request = { path: '/v1/notices/read', headers: { 'x-ks-scope': `${accountId}:2` } } as unknown as Request;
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

const refused = (code: NoticeRefusal) => Promise.resolve({ kind: 'refused' as const, code });

describe('NoticesController', () => {
  it('hands each route the caller’s authority and the unparsed body, and returns the use case’s answer', async () => {
    const list = vi.fn<NoticeUseCases['list']>(() =>
      Promise.resolve({ kind: 'ok', value: { version: 'notices.v1', readId, scope, items: [] } }),
    );
    const markRead = vi.fn<NoticeUseCases['markRead']>(() =>
      Promise.resolve({ kind: 'ok', value: { version: 'notices.v1', scope, marked: 2 } }),
    );
    const controller = new NoticesController({ list, markRead });
    const request = await admitted();
    const read = { version: 'notices.v1' as const, readId };
    expect(await call(controller.readRoute(request), read)).toMatchObject({ items: [] });
    expect(list).toHaveBeenCalledExactlyOnceWith(authority, read);
    const mark = { version: 'notices.v1' as const, target: { kind: 'room' as const, roomId } };
    expect(await call(controller.markReadRoute(request), mark)).toMatchObject({ marked: 2 });
    expect(markRead).toHaveBeenCalledExactlyOnceWith(authority, mark);
  });

  it('answers a refusal as one of Social’s closed problems, and says no more', async () => {
    const controller = new NoticesController({
      list: () => refused('invalid_input'),
      markRead: () => refused('unavailable'),
    });
    const request = await admitted();
    const invalid = await call(controller.readRoute(request), { version: 'notices.v1', readId }).catch(
      (error: unknown) => error,
    );
    expect(invalid).toMatchObject({ status: problemDetails('INVALID_REQUEST').status });
    const unavailable = await call(controller.markReadRoute(request), {
      version: 'notices.v1',
      target: { kind: 'room', roomId },
    }).catch((error: unknown) => error);
    expect(unavailable).toMatchObject({ status: problemDetails('SHARING_UNAVAILABLE').status });
  });
});
