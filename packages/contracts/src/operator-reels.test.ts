import { describe, expect, it } from 'vitest';
import { ReelOrdersSchema, operatorContract } from './index.js';

const attempt = {
  take: 1,
  origin: 'sent',
  state: 'done',
  jobStatus: 'done',
  outcomeCode: null,
  reservedAt: '2026-12-01T10:00:00.000Z',
  finishedAt: '2026-12-01T10:20:00.000Z',
  costUsd: 1.25,
  approved: true,
  selectedCut: 2,
  publishCode: 'published',
  coverageCode: 'mapped',
  publishedAt: '2026-12-01T10:30:00.000Z',
  asset: { assetId: '0199a000-0000-7000-8000-0000000000aa', revision: 1 },
};
const order = {
  orderId: 'o1',
  recipe: 'broad-street',
  twinTitle: null,
  research: false,
  fixture: true,
  createdAt: '2026-12-01T09:00:00.000Z',
  attempts: [attempt],
};

describe('the operator Reel orders contract', () => {
  it('declares one read-only route, GET /v1/operator/reels', () => {
    const route = operatorContract.reelOrders['~orpc'].route;
    expect(`${route.method ?? ''} ${route.path ?? ''}`).toBe('GET /v1/operator/reels');
  });

  it('accepts an order with its attempts and refuses a field it does not name, such as the request text', () => {
    expect(ReelOrdersSchema.safeParse({ orders: [order], totalCostUsd: 1.25 }).success).toBe(true);
    const leaking = { ...order, requestText: 'secret' };
    expect(ReelOrdersSchema.safeParse({ orders: [leaking], totalCostUsd: 0 }).success).toBe(false);
  });
});
