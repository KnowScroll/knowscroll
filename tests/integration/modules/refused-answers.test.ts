import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeAttemptLedger, reasoningOperatorFor } from '@knowscroll/backend/reasoning/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal, silent } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { fixtureStoryWorker } from '../support/story-worker.js';

/** What the production ledger keeps of an answer nobody could read, for the operator (CI fixture model, real PostgreSQL). */
describe('the refused answers of a production job', () => {
  let database: TestDatabase<Database>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('refused_answers');
    await sql`update reasoning.production_scopes set enabled=true where id='scroll-supply'`.execute(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const produceWith = (answer: () => FixtureScenario) =>
    fixtureStoryWorker(database, { answer }).produce('stars-fusion', false, signal());
  const kept = () =>
    database.db
      .selectFrom('reasoning.production_rejected_answers')
      .select(['reason', 'answer_text', 'truncated'])
      .orderBy('recorded_at')
      .execute();

  it('keeps them redacted and lists them for the operator without their words', async () => {
    const key = 'sk-cp-FIXTUREfixtureFIXTUREfixture0000';
    const unreadable = `{"title": "${key}", "note": "https://leak.example/a?X-Amz-Signature=canary" `;
    expect(await produceWith(() => ({ kind: 'success', text: unreadable }))).toMatchObject({ outcome: 'rejected' });
    const rows = await kept();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.reason).toBe('OUTPUT_NOT_ONE_JSON_OBJECT');
      expect(row.answer_text).not.toContain(key);
      expect(row.answer_text).not.toContain('X-Amz-Signature');
    }
    const operator = reasoningOperatorFor(database.db, silent);
    const listed = await operator.listRejectedAnswers(10);
    expect(listed).toHaveLength(rows.length);
    expect(JSON.stringify(listed)).not.toContain('answerText');
    expect(await operator.showRejectedAnswer(listed[0]?.attemptId ?? '')).toMatchObject({
      kind: 'found',
      record: { step: 'primary', roleId: 'content.story' },
    });
    expect(await operator.showRejectedAnswer('not-a-uuid')).toMatchObject({ kind: 'invalid_request' });
  });

  it('bounds a kept answer at 64 KiB, expires it after thirty days and keeps no personal answer', async () => {
    await produceWith(() => ({ kind: 'success', text: `{"filler": "${'x'.repeat(100_000)}"` }));
    const [row] = await kept();
    expect(row?.truncated).toBe(true);
    expect(row?.answer_text.length).toBeLessThanOrEqual(65_536);

    const operator = reasoningOperatorFor(database.db, silent);
    expect((await operator.listRejectedAnswers(10)).length).toBeGreaterThan(0);
    await sql`update reasoning.production_rejected_answers set expires_at = now() - interval '1 second', recorded_at = now() - interval '31 days'`.execute(
      database.db,
    );
    expect(await operator.listRejectedAnswers(10)).toEqual([]);
    expect(await operator.purgeExpired()).toBeGreaterThan(0);
    expect(await kept()).toEqual([]);
    // Only the production ledger can keep a refused answer: the personal ledger has no such operation.
    expect(makeAttemptLedger(database.db).recordRejectedAnswer).toBeUndefined();
  });

  it('names an answer that was cut off as truncated', async () => {
    await produceWith(() => ({ kind: 'truncated', text: '{"title": "Why Orrin has summers' }));
    expect((await kept())[0]?.reason).toBe('OUTPUT_TRUNCATED');
  });
});
