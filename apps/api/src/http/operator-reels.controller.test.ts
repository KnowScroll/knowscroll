import 'reflect-metadata';
import { call } from '@orpc/server';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { ReelOrders } from '@knowscroll/contracts';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import type { OperatorReelOrders, OperatorReview } from '@knowscroll/backend/modules/content';
import type { MayOpen, ReadJourney, ReadOperatorPanels } from '@knowscroll/backend/modules/operator';
import type { Caller } from './callers.js';
import { scopeGuard } from './scope-guard.js';
import { OperatorController } from './operator.controller.js';

const accountId = '0199a000-0000-7000-8000-000000000002';
const universeId = '0199a000-0000-7000-8000-000000000001';
const caller: Caller = { accountId, universeId, privacyEpoch: 1, sessionId: universeId, credential: 'cookie' };
const orders: ReelOrders = { orders: [], totalCostUsd: 0 };

async function admittedRequest(): Promise<Request> {
  const request = { path: '/v1/operator/reels', headers: { 'x-ks-scope': `${accountId}:1` } } as unknown as Request;
  const next = vi.fn();
  await scopeGuard({
    callers: { resolve: () => Promise.resolve(caller), sessionValid: () => Promise.resolve(true) },
    logEvent: () => undefined,
  })(request, {} as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return request;
}

function wired(options: { readonly operator: boolean; readonly listed?: 'listed' | 'not_operator' }) {
  const logged: { event: string; fields: Record<string, unknown> | undefined }[] = [];
  const logEvent = ((event: string, fields?: Record<string, unknown>) => {
    logged.push({ event, fields });
  }) as unknown as LogEvent;
  const mayOpen: MayOpen = (_accountId, door) => Promise.resolve(options.operator && door === 'operator_screens');
  const list = vi.fn<OperatorReelOrders['list']>(() =>
    Promise.resolve(options.listed === 'not_operator' ? { kind: 'not_operator' } : { kind: 'listed', orders }),
  );
  const controller = new OperatorController(
    logEvent,
    mayOpen,
    vi.fn<ReadOperatorPanels>(),
    vi.fn<ReadJourney>(),
    {} as OperatorReview,
    { list: (id) => list(id) },
  );
  return { controller, list, logged };
}

describe('the operator Reel orders route', () => {
  it('answers an account that is not an operator with not found and never reaches the ledger', async () => {
    const { controller, list, logged } = wired({ operator: false });
    await expect(call(controller.reelOrdersRoute(await admittedRequest()), {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(list).not.toHaveBeenCalled();
    expect(logged).toEqual([
      { event: 'operator.refused', fields: { route: '/v1/operator/reels', reasonCode: 'not_operator' } },
    ]);
  });

  it('answers not found when the list itself says the account may not read it (a world without operator tools)', async () => {
    const { controller } = wired({ operator: true, listed: 'not_operator' });
    await expect(call(controller.reelOrdersRoute(await admittedRequest()), {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('gives an operator the orders for the signed-in account and logs only a count', async () => {
    const { controller, list, logged } = wired({ operator: true });
    await expect(call(controller.reelOrdersRoute(await admittedRequest()), {})).resolves.toEqual(orders);
    expect(list).toHaveBeenCalledWith(accountId);
    expect(logged).toEqual([
      { event: 'operator.read', fields: { route: '/v1/operator/reels', outcome: 'read', count: 0 } },
    ]);
  });
});
