import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import {
  makeWithProductionScope,
  productionTransactionOf,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import { planLibraryProduction, produceScrollJob, ProduceScrollJobSchema } from '@knowscroll/backend/modules/content';
import {
  makeEnqueueScrollProduction,
  makeReviewGate,
  readLibraryStatus,
} from '@knowscroll/backend/modules/content/nest-providers';
import { productionStore } from '../../../packages/backend/src/modules/content/production/store.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { storeStory } from '../support/story.js';
import { answerOfStory } from '../support/story-model.js';
import { fixtureStoryWorker, type StoryAnswer } from '../support/story-worker.js';

const RECIPE = 'stars-fusion';
const { assetId } = RECIPES[RECIPE];
const reviewer = 'cli:ci-reviewer';
/** What the writer says when the research holds no story: the take is spent. */
const noStory = (): FixtureScenario => ({ kind: 'success', text: '{"noStory": "Nobody is named."}' });
const lost = (): FixtureScenario => ({ kind: 'gateway_timeout' });

describe('the takes of a recipe (CI fixture model, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('production_takes');
    await sql`update reasoning.production_scopes set enabled=true where id='scroll-supply'`.execute(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const setup = (answer: StoryAnswer = answerOfStory) => fixtureStoryWorker(database, { answer });
  const take = (p: ReturnType<typeof setup>, number: number, recipe: string = RECIPE) =>
    p.run(produceScrollJob(recipe, number), { signal: signal() });
  const standing = async () => (await readLibraryStatus(database.db, [RECIPE]))[0];
  const takes = async () =>
    (
      await sql<{ take: number; state: string; conflict: boolean }>`select take, state,
        outcomes @> '[{"role":"checks","kind":"rejected","code":"asset_conflict"}]'::jsonb as conflict
        from content.scroll_production_runs where topic = ${RECIPE} order by take`.execute(database.db)
    ).rows.map((row) => [row.take, row.conflict ? 'asset_conflict' : row.state] as const);

  it('makes take 2 after take 1 was rejected, as a new business run that resends nothing', async () => {
    let answer: StoryAnswer = noStory;
    const p = setup((user) => answer(user));
    expect(await take(p, 1)).toMatchObject({ kind: 'finished', result: { outcome: 'rejected', take: 1 } });
    const asked = p.asked.length;
    expect(await standing()).toMatchObject({ state: 'retryable', job: 'rejected', takes: 1 });
    // The rejected take stays final: asking for it again reports it and sends nothing.
    expect(await take(p, 1)).toMatchObject({ result: { outcome: 'rejected' } });
    expect(p.asked).toHaveLength(asked);

    answer = answerOfStory;
    expect(await take(p, 2)).toMatchObject({ result: { outcome: 'published', take: 2, revision: 1 } });
    expect(await takes()).toEqual([
      [1, 'rejected'],
      [2, 'published'],
    ]);
    const runs = await database.db.selectFrom('content.scroll_production_runs').select('writer_run_id').execute();
    expect(new Set(runs.map((row) => row.writer_run_id)).size).toBe(2);
    // The story waits at the review gate; an operator releases it.
    expect(await standing()).toMatchObject({ state: 'held', takes: 2 });
    await makeReviewGate(database.db).release({ assetId, revision: 1, decidedBy: reviewer });
    // The recipe of a served story may be taken again (D-197). The revision that take leaves held takes no further take.
    expect(await take(p, 3)).toMatchObject({ result: { outcome: 'published', take: 3, revision: 2, held: true } });
    expect(await take(p, 4)).toMatchObject({ result: { outcome: 'take_refused' } });
  });

  it('refuses a take that skips a take, and one after an unknown attempt', async () => {
    const p = setup(lost);
    expect(await take(p, 2)).toMatchObject({ kind: 'finished', result: { outcome: 'take_refused', take: 2 } });
    expect(await takes()).toEqual([]);
    expect(await take(p, 1)).toMatchObject({ result: { outcome: 'unknown' } });
    // A lost answer is asked for once more, as another run. Both may have reached the provider: no later take may start, and nothing more is sent.
    expect(p.asked).toEqual(['plan', 'plan']);
    expect(await take(p, 2)).toMatchObject({ result: { outcome: 'take_refused' } });
    expect(p.asked).toHaveLength(2);
    expect(await takes()).toEqual([[1, 'unknown']]);
    expect(await standing()).toMatchObject({ state: 'stopped', takes: 1 });
  });

  it('allows three takes in all and no fourth', async () => {
    const p = setup(noStory);
    for (const number of [1, 2, 3])
      expect(await take(p, number)).toMatchObject({ result: { outcome: 'rejected', take: number } });
    expect(await standing()).toMatchObject({ state: 'stopped', takes: 3 });
    const asked = p.asked.length;
    expect(await take(p, 4)).toMatchObject({ result: { outcome: 'take_refused' } });
    expect(p.asked).toHaveLength(asked);
    expect(await takes()).toHaveLength(3);
    // The numbers go to six, to leave room for refused takes that do not count; the job schema and the database refuse a seventh.
    expect(ProduceScrollJobSchema.safeParse({ ...produceScrollJob(RECIPE), take: 6 }).success).toBe(true);
    expect(ProduceScrollJobSchema.safeParse({ ...produceScrollJob(RECIPE), take: 7 }).success).toBe(false);
    await expect(
      sql`insert into content.scroll_production_runs (id,topic,policy_version,take,target_revision,scope_generation,state,writer_run_id) values (gen_random_uuid(),${RECIPE},'ci-version',7,1,1,'research',gen_random_uuid())`.execute(
        database.db,
      ),
    ).rejects.toMatchObject({ constraint: 'scroll_production_runs_take_check' });
  });

  it('plans the next take of a rejected recipe and skips one that cannot be taken again', async () => {
    await take(setup(noStory), 1);
    await take(setup(lost), 1, 'tides');
    const plan = planLibraryProduction(await readLibraryStatus(database.db, [RECIPE, 'tides', 'greenhouse']));
    expect(plan.queue).toEqual([
      { recipe: RECIPE, take: 2 },
      { recipe: 'greenhouse', take: 1 },
    ]);
    expect(plan.skipped).toEqual([{ recipe: 'tides', reason: 'stopped' }]);

    const boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
    try {
      const enqueue = makeEnqueueScrollProduction(boss);
      expect(await enqueue(RECIPE, 2)).toBe('queued');
      expect(await enqueue(RECIPE, 2)).toBe('already_queued');
      // A different take is a different job.
      expect(await enqueue(RECIPE, 3)).toBe('queued');
    } finally {
      await boss.stop({ graceful: false });
    }
  });

  it('creates a take once however many senders ask at the same moment', async () => {
    await take(setup(noStory), 1);
    const store = productionStore(database.db);
    const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5000 });
    const ask = () =>
      withScope({ scopeId: 'scroll-supply', generation: 1 }, (scope) =>
        store.create(productionTransactionOf(scope), RECIPE, assetId, 1, 2),
      );
    const results = await Promise.all([ask(), ask(), ask()]);
    const jobs = results.map((entered) => (entered.kind === 'entered' ? entered.value : undefined));
    expect(jobs.filter((job) => job?.kind === 'job' && job.created)).toHaveLength(1);
    expect((await takes()).filter(([number]) => number === 2)).toHaveLength(1);
  });

  describe('takes that ended asset_conflict (D-439)', () => {
    const setStatus = (status: 'held' | 'withdrawn') =>
      sql`update content.assets set status = ${status} where id = ${assetId}::uuid`.execute(database.db);
    /** The asset is withdrawn, so the take ends before the research and the writer send anything. */
    const refusedTake = async (number: number) => {
      const p = setup();
      expect(await take(p, number)).toMatchObject({ result: { outcome: 'rejected', take: number } });
      expect(p.asked).toEqual([]);
    };

    beforeEach(async () => {
      await storeStory(database.db, { assetId, held: true });
      await makeReviewGate(database.db).reject({ assetId, revision: 1, decidedBy: reviewer, reason: 'ci: rejected' });
    });

    it('counts them while the asset is withdrawn, and stops at three', async () => {
      await setStatus('withdrawn');
      await refusedTake(1);
      expect(await standing()).toMatchObject({ state: 'retryable', takes: 1, latestTake: 1, job: 'rejected' });
      await refusedTake(2);
      await refusedTake(3);
      expect(await standing()).toMatchObject({ state: 'stopped', takes: 3, latestTake: 3 });
      const p = setup();
      expect(await take(p, 4)).toMatchObject({ result: { outcome: 'take_refused' } });
      expect(p.asked).toEqual([]);
      expect(await takes()).toHaveLength(3);
    });

    it('still refuses a take whose asset is withdrawn while the story is made', async () => {
      const p = setup(async (user) => {
        await setStatus('withdrawn');
        return answerOfStory(user);
      });
      expect(await take(p, 1)).toMatchObject({ result: { outcome: 'rejected' } });
      expect(p.asked.length).toBeGreaterThan(0);
      expect(await takes()).toEqual([[1, 'asset_conflict']]);
    });

    it('does not count them while the asset is held, and the next take publishes', async () => {
      await setStatus('withdrawn');
      await refusedTake(1);
      await setStatus('held');
      expect(await standing()).toMatchObject({
        state: 'retryable',
        takes: 0,
        takesLeft: 3,
        latestTake: 1,
        refusedTakes: 1,
        job: 'refused',
      });
      expect(await take(setup(), 2)).toMatchObject({ result: { outcome: 'published', revision: 2, held: true } });
      expect(await takes()).toEqual([
        [1, 'asset_conflict'],
        [2, 'published'],
      ]);
      expect(await standing()).toMatchObject({ state: 'held', takes: 1, latestTake: 2, refusedTakes: 1 });
    });

    it('cannot pass take 6, however many were refused', async () => {
      await setStatus('withdrawn');
      for (const number of [1, 2, 3]) await refusedTake(number);
      await setStatus('held');
      // Takes 4 to 6 lose a race the job cannot be made to lose here, so the rows are written as the job writes them.
      for (const number of [4, 5, 6])
        await sql`insert into content.scroll_production_runs
            (id, topic, policy_version, take, target_revision, scope_generation, state, writer_run_id, outcomes, completed_at)
          select gen_random_uuid(), topic, policy_version, ${number}::integer, 2, 1, 'rejected', gen_random_uuid(), outcomes, now()
          from content.scroll_production_runs where topic = ${RECIPE} and take = 1`.execute(database.db);
      expect(await standing()).toMatchObject({ state: 'stopped', takes: 0, latestTake: 6, takesLeft: 0 });
    });
  });
});
