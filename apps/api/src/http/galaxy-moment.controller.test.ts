import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { GalaxyMomentUseCases } from '@knowscroll/backend/modules/scenes';
import { GalaxyMomentController } from './galaxy-moment.controller.js';
import { scopeGuard } from './scope-guard.js';

const id = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const input = { version: 'galaxy-moment.v1' as const, readId: id(4) };
const value = {
  ...input,
  scope: { universeId: id(2), privacyEpoch: 1 },
  recordedAt: '2026-12-12T10:00:00.000Z',
  awaiting: [{ systemId: id(6), formedAt: '2026-12-12T09:00:00.000Z' }],
};
async function request() {
  const req = {
    path: '/v1/universe/galaxy-moments/read',
    headers: { 'x-ks-scope': `${id(1)}:1` },
  } as unknown as Request;
  const next = vi.fn();
  await scopeGuard({
    callers: {
      resolve: () =>
        Promise.resolve({
          accountId: id(1),
          universeId: id(2),
          privacyEpoch: 1,
          sessionId: id(5),
          credential: 'bearer',
        }),
      sessionValid: () => Promise.resolve(true),
    },
    logEvent: () => undefined,
  })(req, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return req;
}
const moments = (read: GalaxyMomentUseCases['read']): GalaxyMomentUseCases => ({
  read,
  claim: vi.fn(),
  finish: vi.fn(),
});

describe('guarded galaxy moment controller (synthetic ports only)', () => {
  it('passes the exact caller authority and input, and requires the actual guard', async () => {
    const read = vi.fn<GalaxyMomentUseCases['read']>(() => Promise.resolve({ kind: 'accepted', value }));
    const controller = new GalaxyMomentController(moments(read));
    expect(await call(controller.read(await request()), input)).toEqual(value);
    expect(read).toHaveBeenCalledExactlyOnceWith(
      { universeId: id(2), privacyEpoch: 1, actor: { kind: 'account', accountId: id(1) } },
      input,
    );
    await expect(call(controller.read({} as Request), input)).rejects.toThrow('without the scope guard');
  });

  it('refuses an answer made for another universe, epoch or read', async () => {
    const req = await request();
    for (const corrupt of [
      { ...value, readId: id(8) },
      { ...value, scope: { ...value.scope, universeId: id(8) } },
      { ...value, scope: { ...value.scope, privacyEpoch: 2 } },
    ]) {
      const controller = new GalaxyMomentController(
        moments(() => Promise.resolve({ kind: 'accepted', value: corrupt })),
      );
      await expect(call(controller.read(req), input)).rejects.toMatchObject({ code: 'INTERNAL' });
    }
  });

  it('turns a refusal into its problem', async () => {
    const controller = new GalaxyMomentController(
      moments(() => Promise.resolve({ kind: 'refused', code: 'PRIVACY_EPOCH_CHANGED' })),
    );
    await expect(call(controller.read(await request()), input)).rejects.toMatchObject({ status: 409 });
  });

  it('rejects unknown fields before the use case runs', async () => {
    const read = vi.fn();
    const controller = new GalaxyMomentController(moments(read));
    await expect(call(controller.read(await request()), { ...input, extra: 1 } as never)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(read).not.toHaveBeenCalled();
  });
});
