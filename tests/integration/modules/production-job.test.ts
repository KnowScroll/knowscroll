import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBoss, drainConsumers, jobConsumer, startConsumers } from '@knowscroll/backend/infrastructure/jobs';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  produceScrollJob,
  produceScrollSingletonKey,
  produceScrollQueue,
  type ProduceScrollJob,
} from '@knowscroll/backend/modules/content';
import {
  makeEnqueueScrollProduction,
  makeResendOpenTakes,
  readLibraryStatus,
} from '@knowscroll/backend/modules/content/nest-providers';
import type { ProductionReasoningHarness } from '@knowscroll/backend/reasoning';
import { makeProductionHasRoom } from '@knowscroll/backend/reasoning/nest-providers';
import { makeWithProductionScope } from '@knowscroll/backend/infrastructure/postgres';
import {
  extractResearch,
  ResearchRefusal,
} from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { gate, signal, silent } from '../support/fixture-model.js';
import { answerOfStory, storyResearchFor } from '../support/story-model.js';
import { fixtureStoryWorker } from '../support/story-worker.js';

const RECIPE = 'stars-fusion';
const ONE_PAGE_RECIPE = 'https-handshake';
/** Two paragraphs of an invented lighthouse: too long for an empty page, and too few passages for a story. */
const THIN = [
  'The Skerry lighthouse keeper winds the lamp clockwork every four hours through the long winter nights. A prism ring around the flame gathers the light into a single beam that sweeps across the water. Sailors count the seconds between flashes to learn which lighthouse they are approaching on the coast.',
  'Fog signals complement the beam, because light cannot cross a thick bank of fog for any useful distance. The tower stands twenty-one metres tall, which places the lamp high enough to clear distant waves. Today the clockwork has been replaced by a small motor, though the prisms are still the original glass.',
];
const delivery = () => ({ signal: signal() });
/** The ledger works, and the process dies at the first question. */
const crashing = (harness: ProductionReasoningHarness): ProductionReasoningHarness => ({
  ...harness,
  proposeProduction: () => Promise.reject(new Error('CI_CRASH_BEFORE_WRITER')),
});

describe('Scroll production as worker jobs (CI fixture model, real PostgreSQL and pg-boss; no provider network)', () => {
  let database: TestDatabase<Database>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('production_job');
    await sql`update reasoning.production_scopes set enabled=true where id='scroll-supply'`.execute(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const setup = (options: Parameters<typeof fixtureStoryWorker>[1] = {}) => fixtureStoryWorker(database, options);
  const runRow = (recipe = RECIPE) =>
    database.db
      .selectFrom('content.scroll_production_runs')
      .select(['state', 'asset_id', 'outcomes'])
      .where('topic', '=', recipe)
      .executeTakeFirst();
  const standing = async () => (await readLibraryStatus(database.db, [RECIPE]))[0];

  it('stores the story held on a delivery, and a second delivery of the same job does nothing more', async () => {
    const p = setup();
    const first = await p.run(produceScrollJob(RECIPE), delivery());
    expect(first).toMatchObject({ kind: 'finished', result: { outcome: 'published', revision: 1, held: true } });
    const asked = p.asked.length;
    // The redelivery reports the finished job as it stands, and sends nothing.
    const again = await p.run(produceScrollJob(RECIPE), delivery());
    expect(again).toEqual({ ...first, result: { ...(first as { result: object }).result, held: undefined } });
    expect(p.asked).toHaveLength(asked);
    expect(await runRow()).toMatchObject({ state: 'published' });
  });

  it('drops a job for another recipe version or for a recipe the plan does not hold, touching nothing', async () => {
    const p = setup();
    expect(await p.run({ ...produceScrollJob(RECIPE), policyVersion: 'scroll-production.v0' }, delivery())).toEqual({
      kind: 'skipped',
      reason: 'policy_version',
    });
    expect(await p.run(produceScrollJob('not-in-the-plan'), delivery())).toEqual({
      kind: 'skipped',
      reason: 'unknown_recipe',
    });
    expect(p.asked).toEqual([]);
    expect(await database.db.selectFrom('content.scroll_production_runs').select('id').execute()).toEqual([]);
  });

  it('says how many requests a dry run could make, and does no database or provider work', async () => {
    const p = setup();
    expect(await p.produce(RECIPE, true, signal())).toEqual({
      outcome: 'dry_run',
      requestBound: expect.any(Number) as number,
    });
    expect(p.asked).toEqual([]);
    expect(await database.db.selectFrom('content.scroll_production_runs').select('id').execute()).toEqual([]);
  });

  it('leaves an attempt of unknown outcome unknown and never resends it, however often it is delivered', async () => {
    const p = setup({ answer: () => ({ kind: 'gateway_timeout' }) });
    for (let time = 0; time < 2; time += 1)
      expect(await p.run(produceScrollJob(RECIPE), delivery())).toMatchObject({
        kind: 'finished',
        result: { outcome: 'unknown' },
      });
    // Once more as a run of its own, and never again.
    expect(p.asked).toEqual(['plan', 'plan']);
  });

  it('fails a delivery when the production scope is switched off, so the job retries instead of vanishing', async () => {
    const p = setup();
    await sql`update reasoning.production_scopes set enabled=false where id='scroll-supply'`.execute(database.db);
    await expect(p.run(produceScrollJob(RECIPE), delivery())).rejects.toThrow('SCROLL_PRODUCTION_SCOPE_REFUSED');
    expect(p.asked).toEqual([]);
  });

  it('pauses when the provider quota is spent, sends nothing, and resumes the same job once it allows', async () => {
    let quotaSpent = true;
    const p = setup({
      quota: () => ({
        verdict: quotaSpent ? 'unavailable' : 'not_applicable',
        intervalRemainingPercent: null,
        weeklyRemainingPercent: null,
      }),
    });
    expect(await p.run(produceScrollJob(RECIPE), delivery())).toMatchObject({
      kind: 'finished',
      result: { outcome: 'paused', codes: ['quota_unavailable'] },
    });
    expect(p.asked).toEqual([]);
    expect(await standing()).toMatchObject({ state: 'running', job: 'writer' });
    quotaSpent = false;
    expect(await p.run(produceScrollJob(RECIPE), delivery())).toMatchObject({
      kind: 'finished',
      result: { outcome: 'published' },
    });
    // The attempt that sent nothing before the pause is not part of the lineage: the Scroll is still
    // attributed to its topic and bound to its facets, so a person who asked for it can be served.
    expect(await database.db.selectFrom('content.encounter_topics').select('topic_id').execute()).toEqual([
      { topic_id: RECIPES[RECIPE].topicId },
    ]);
    expect((await runRow())?.outcomes).not.toContainEqual(expect.objectContaining({ code: 'attribution_unverified' }));
    const bound = await database.db.selectFrom('content.region_bindings').select('facet_id').execute();
    expect(bound.length).toBeGreaterThan(0);
  });

  it('resumes the same job after a crash before the first question, without fetching the research again', async () => {
    await expect(setup({ harness: crashing }).run(produceScrollJob(RECIPE), delivery())).rejects.toThrow(
      'CI_CRASH_BEFORE_WRITER',
    );
    expect(await runRow()).toMatchObject({ state: 'writer' });
    expect(await standing()).toMatchObject({ state: 'running' });
    const fetched: string[] = [];
    const again = setup({
      research: (url) => {
        fetched.push(url);
        return Promise.reject(new Error('CI_NO_SECOND_FETCH'));
      },
    });
    expect(await again.run(produceScrollJob(RECIPE), delivery())).toMatchObject({ result: { outcome: 'published' } });
    expect(fetched).toEqual([]);
  });

  it('refuses to resume on stored research whose text was changed, before any model call', async () => {
    await expect(setup({ harness: crashing }).run(produceScrollJob(RECIPE), delivery())).rejects.toThrow();
    await sql`update content.scroll_production_runs set research=jsonb_set(research,'{0,passages,0,text}','"tampered CI passage"'::jsonb)`.execute(
      database.db,
    );
    const p = setup();
    expect(await p.run(produceScrollJob(RECIPE), delivery())).toMatchObject({
      result: { outcome: 'rejected', codes: ['research_integrity'] },
    });
    expect(p.asked).toEqual([]);
    expect(await database.db.selectFrom('content.asset_revisions').select('asset_id').execute()).toEqual([]);
  });

  describe('research failures', () => {
    it('does not spend a take on a transient failure: the job waits at research and the same take publishes', async () => {
      let failure: Error | undefined = new ResearchRefusal('network_failed');
      const p = setup({
        research: (url, characters) =>
          failure === undefined ? Promise.resolve(storyResearchFor(url, characters)) : Promise.reject(failure),
      });
      const deliver = () => p.run(produceScrollJob(RECIPE, 1), delivery());
      await expect(deliver()).rejects.toThrow('SCROLL_PRODUCTION_RESEARCH_UNAVAILABLE');
      expect(p.asked).toEqual([]);
      expect(await runRow()).toMatchObject({ state: 'research' });
      expect(await standing()).toMatchObject({ state: 'running', takes: 1 });
      // A plain error (not a refusal of the sources) is a blip as well.
      failure = new Error('socket hang up');
      await expect(deliver()).rejects.toThrow('SCROLL_PRODUCTION_RESEARCH_UNAVAILABLE');
      failure = undefined;
      expect(await deliver()).toMatchObject({ kind: 'finished', result: { outcome: 'published', take: 1 } });
      expect(await standing()).toMatchObject({ takes: 1 });
    });

    it.each([
      ['a page that says it is gone', new ResearchRefusal('soft_404')],
      ['a page that is gone', new ResearchRefusal('http_refused', 404)],
      ['a host that refuses', new ResearchRefusal('http_refused', 403)],
    ])('still rejects a take on a verdict about the sources: %s', async (_what, refusal) => {
      const p = setup({ research: () => Promise.reject(refusal) });
      expect(await p.run(produceScrollJob(RECIPE, 1), delivery())).toMatchObject({
        kind: 'finished',
        result: { outcome: 'rejected', codes: [refusal.code] },
      });
      expect(await standing()).toMatchObject({ state: 'retryable', takes: 1 });
    });

    it('waits for a host that is busy', async () => {
      const p = setup({ research: () => Promise.reject(new ResearchRefusal('http_refused', 503)) });
      await expect(p.run(produceScrollJob(RECIPE, 1), delivery())).rejects.toThrow(
        'SCROLL_PRODUCTION_RESEARCH_UNAVAILABLE',
      );
      expect(await runRow()).toMatchObject({ state: 'research' });
    });

    it('rejects research with too few passages before any model call', async () => {
      const p = setup({
        research: (url) =>
          Promise.resolve(
            extractResearch(
              `<html><title>CI fixture</title><main>${THIN.map((text) => `<p>${text}</p>`).join('')}</main></html>`,
              url,
              '2026-12-01T00:00:00.000Z',
            ),
          ),
      });
      expect(await p.produce(ONE_PAGE_RECIPE, false, signal())).toMatchObject({
        outcome: 'rejected',
        codes: ['evidence_insufficient'],
      });
      expect(p.asked).toEqual([]);
    });

    it.each(['success', 'refusal'] as const)(
      'lets one delivery work at a time: a second one that comes while the research ends with %s does nothing',
      async (outcome) => {
        const entered = gate();
        const release = gate();
        const first = setup({
          research: async (url, characters) => {
            entered.open();
            await release.promise;
            if (outcome === 'refusal') throw new ResearchRefusal('soft_404');
            return storyResearchFor(url, characters);
          },
        });
        const working = first.run(produceScrollJob(RECIPE), delivery());
        try {
          await entered.promise;
          const second = setup();
          await expect(second.run(produceScrollJob(RECIPE), delivery())).rejects.toThrow(
            'SCROLL_PRODUCTION_IN_PROGRESS',
          );
          expect(second.asked).toEqual([]);
        } finally {
          release.open();
        }
        expect(await working).toMatchObject({
          result: { outcome: outcome === 'success' ? 'published' : 'rejected' },
        });
      },
    );
  });

  it('keeps one job per recipe version in flight however many senders ask, and runs it once through a real queue consumer', async () => {
    const p = setup({ answer: answerOfStory });
    const quiet = { onError: () => undefined, onWarning: () => undefined };
    const producerBoss = createBoss(database.settings, 'producer', quiet);
    const consumerBoss = createBoss(database.settings, 'consumer', quiet);
    await producerBoss.start();
    await consumerBoss.start();
    const jobsIn = async (state: string) =>
      (
        await sql`select 1 from pgboss.job where name=${produceScrollQueue.name} and state=${state}
          and singleton_key=${produceScrollSingletonKey(produceScrollJob(RECIPE))}`.execute(database.db)
      ).rows.length;
    try {
      const enqueue = makeEnqueueScrollProduction(producerBoss);
      expect(await enqueue(RECIPE, 1)).toBe('queued');
      expect(await enqueue(RECIPE, 1)).toBe('already_queued');
      const consumers = [
        jobConsumer(produceScrollQueue, async (job: ProduceScrollJob, deliveryOf) => {
          await p.run(job, deliveryOf);
        }),
      ];
      await startConsumers(consumerBoss, consumers, silent);
      await expect.poll(async () => (await runRow())?.state, { timeout: 30_000, interval: 250 }).toBe('published');
      await expect.poll(() => jobsIn('completed'), { timeout: 30_000, interval: 250 }).toBe(1);
      const asked = p.asked.length;
      // A finished job does not block a new send; the redelivery finds the finished run and sends nothing.
      expect(await enqueue(RECIPE, 1)).toBe('queued');
      await expect.poll(() => jobsIn('completed'), { timeout: 30_000, interval: 250 }).toBe(2);
      expect(p.asked).toHaveLength(asked);
      await drainConsumers(consumerBoss, consumers.length, 5_000, silent);
    } finally {
      await producerBoss.stop({ graceful: false });
      await consumerBoss.stop({ graceful: false });
    }
  });

  describe('a story that stopped on its way (D-526)', () => {
    const authority = { scopeId: 'scroll-supply', generation: 1 } as const;
    const ample = { requestsPerDay: 1_000, tokensPerDay: 100_000_000 };
    /** One pass of the sweep, over a queue that only writes down what it was sent. */
    const sweep = async (role = ample) => {
      const sent: (readonly [string, number])[] = [];
      const resend = makeResendOpenTakes({
        db: database.db,
        generation: authority.generation,
        hasRoom: makeProductionHasRoom({
          db: database.db,
          withScope: makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5_000 }),
          authority,
          caps: { global: ample, scope: ample, role },
        }),
        enqueue: (recipe, take) => {
          sent.push([recipe, take]);
          return Promise.resolve('queued');
        },
      });
      expect(await resend()).toBe(sent.length);
      return sent;
    };
    const interrupted = async () => {
      const stopped = setup({ harness: crashing });
      await expect(stopped.run(produceScrollJob(RECIPE), delivery())).rejects.toThrow('CI_CRASH_BEFORE_WRITER');
      expect(await runRow()).toMatchObject({ state: 'writer' });
    };

    it('is sent again by the sweep, and never again once it has ended', async () => {
      expect(await sweep()).toEqual([]);
      await interrupted();
      expect(await sweep()).toEqual([[RECIPE, 1]]);
      expect(await setup().run(produceScrollJob(RECIPE), delivery())).toMatchObject({
        result: { outcome: 'published' },
      });
      expect(await sweep()).toEqual([]);
    });

    it('gets its turn although ten older ones stop every time', async () => {
      const others = Object.keys(RECIPES)
        .filter((recipe) => recipe !== RECIPE)
        .slice(0, 10);
      const stuck = setup({ research: () => Promise.reject(new ResearchRefusal('network_failed')) });
      for (const recipe of others)
        await expect(stuck.run(produceScrollJob(recipe), delivery())).rejects.toThrow('RESEARCH_UNAVAILABLE');
      await interrupted();
      // Each pass leaves out one of the eleven, by chance. That it is the same one a dozen times has a chance of one in 3,000,000,000,000.
      const sent = new Set<string>();
      for (let pass = 0; pass < 12; pass += 1) for (const [recipe] of await sweep()) sent.add(recipe);
      expect(sent).toContain(RECIPE);
    });

    it('waits while the day has no room for a question', async () => {
      await interrupted();
      expect(await sweep({ requestsPerDay: 0, tokensPerDay: 100_000_000 })).toEqual([]);
      expect(await sweep({ requestsPerDay: 1_000, tokensPerDay: 31_999 })).toEqual([]);
    });

    it('is left to a person after a week, and so is one of another version or generation', async () => {
      await interrupted();
      const change = (set: Record<string, unknown>) =>
        database.db.updateTable('content.scroll_production_runs').set(set).where('topic', '=', RECIPE).execute();
      await change({ policy_version: 'scroll-production-v3.v1' });
      expect(await sweep()).toEqual([]);
      await change({ policy_version: produceScrollJob(RECIPE).policyVersion, scope_generation: 2 });
      expect(await sweep()).toEqual([]);
      await change({ scope_generation: 1, created_at: sql`now() - interval '8 days'` });
      expect(await sweep()).toEqual([]);
    });
  });
});
