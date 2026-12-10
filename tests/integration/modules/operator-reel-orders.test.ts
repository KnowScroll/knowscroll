import { createHash, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ReelOrdersSchema } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeOperatorReelOrders } from '@knowscroll/backend/modules/content/nest-providers';
import type { OperatorReelOrders } from '@knowscroll/backend/modules/content';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

/**
 * The operator's list of cutroom-v2 Reel orders (#913): who may read it, what it shows of the two ledger tables (the twin's title,
 * the attempts oldest take first, the cost and its total) and what it never carries. Orders and attempts are authored rows in a
 * disposable database, never a record of any run.
 */
describe('the operator list of cutroom-v2 Reel orders (real PostgreSQL, authored ledger rows)', () => {
  let database: TestDatabase<Database>;
  let orders: OperatorReelOrders;
  let liveOrders: OperatorReelOrders;
  const operator = 'operator-account';
  const twin = randomUUID();
  const earlierTwin = randomUUID();
  const orderId = randomUUID();
  const emptyTwinOrderId = randomUUID();

  const requestId = () => `ks-reel-${randomUUID().replaceAll('-', '')}`;
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');

  beforeAll(async () => {
    database = await createTestDatabase<Database>('operator_reel_orders');
    const { db } = database;
    const isOperator = (accountId: string) => Promise.resolve(accountId === operator);
    orders = makeOperatorReelOrders({ db, isOperator, world: 'dev' });
    liveOrders = makeOperatorReelOrders({ db, isOperator, world: 'live' });
    for (const [asset, title] of [
      [twin, 'The pump on Broad Street'],
      [earlierTwin, 'An earlier twin'],
    ] as const) {
      await db
        .insertInto('content.assets')
        .values({ id: asset, revision: 1, kind: 'scroll', status: 'admitted' })
        .execute();
      await db
        .insertInto('content.asset_revisions')
        .values({
          asset_id: asset,
          revision: 1,
          provenance_kind: 'generated',
          document_version: 'scroll-document.v3',
          document: JSON.stringify({ title }),
          document_sha256: '0'.repeat(64),
          explanation_unit_id: 'unit-a',
          language: 'en',
          title,
          reading_facts: JSON.stringify({}),
        })
        .execute();
    }
    await sql`insert into content.cutroom_v2_orders (id, recipe_key, twin_asset_id, twin_revision, explanation_unit_id, topic_id, research, facts_json, request_text, created_at)
      values (${orderId}::uuid, 'broad-street', ${twin}::uuid, 1, 'unit-a', 'earth.cholera', false, '[]'::jsonb, 'SECRET REQUEST TEXT', '2026-12-01T09:00:00Z')`.execute(
      db,
    );
    const request = 'request body';
    for (const [take, state, cost] of [
      [1, 'refused', null],
      [2, 'accepted', '1.2500'],
      [3, 'accepted', '0.7500'],
    ] as const) {
      await sql`insert into content.cutroom_v2_attempts (id, order_id, take, origin, request_id, request_utf8, request_sha256, state, outcome_code, job_id, dispatched_at, job_status, finished_at, cost_usd)
        values (${randomUUID()}::uuid, ${orderId}::uuid, ${take}, 'sent', ${requestId()}, ${request}, ${sha(request)}, ${state},
          ${state === 'refused' ? 'busy' : null}, ${state === 'accepted' ? `job-${String(take)}` : null}, clock_timestamp(),
          ${state === 'accepted' ? 'done' : null}, ${state === 'accepted' ? sql`clock_timestamp()` : null}, ${cost}::numeric)`.execute(
        db,
      );
    }
    // An older order with no attempt yet.
    await sql`insert into content.cutroom_v2_orders (id, recipe_key, twin_asset_id, twin_revision, explanation_unit_id, topic_id, research, facts_json, request_text, created_at)
      values (${emptyTwinOrderId}::uuid, 'earlier', ${earlierTwin}::uuid, 1, 'unit-a', 'earth.cholera', false, '[]'::jsonb, 'x', '2026-11-01T09:00:00Z')`.execute(
      db,
    );
  });
  afterAll(async () => {
    await database.drop();
  });

  it('answers an account that is not an operator, and any account in the live world, with not_operator', async () => {
    expect(await orders.list('someone-else')).toEqual({ kind: 'not_operator' });
    expect(await liveOrders.list(operator)).toEqual({ kind: 'not_operator' });
  });

  it('lists the newest order first with the twin title, its attempts by take, and the total cost', async () => {
    const result = await orders.list(operator);
    if (result.kind !== 'listed') throw new Error('an operator is shown the list');
    expect(ReelOrdersSchema.safeParse(result.orders).success).toBe(true);
    expect(result.orders.orders.map((order) => order.recipe)).toEqual(['broad-street', 'earlier']);
    const [first] = result.orders.orders;
    expect(first).toMatchObject({ orderId, twinTitle: 'The pump on Broad Street', research: false, fixture: false });
    expect(
      first?.attempts.map((attempt) => [attempt.take, attempt.state, attempt.costUsd, attempt.outcomeCode]),
    ).toEqual([
      [1, 'refused', null, 'busy'],
      [2, 'accepted', 1.25, null],
      [3, 'accepted', 0.75, null],
    ]);
    expect(result.orders.totalCostUsd).toBe(2);
    expect(result.orders.orders[1]?.attempts).toEqual([]);
  });

  it('never carries the request text or the facts', async () => {
    const result = await orders.list(operator);
    expect(JSON.stringify(result)).not.toContain('SECRET REQUEST TEXT');
  });
});
