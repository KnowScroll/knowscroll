import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import pg from 'pg';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyQueueDeclarations,
  createBoss,
  defineQueue,
  drainConsumers,
  jobConsumer,
  makeEnqueueInTransaction,
  startConsumers,
  type JobConsumer,
} from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { quoteIdentifier, withAdmin } from '../support/admin.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  echoRole,
  fixtureContext,
  fixtureHarness,
  fixtureModel,
  fixtureRun,
  fixtureSettings,
  systemAuthority,
} from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { seedPerson } from '../support/fixtures.js';
import { fixtureModelQueue } from '../support/queues.js';

const silent: LogEvent = () => undefined;
const diagnostics = { onError: () => undefined, onWarning: () => undefined };

/** Longer than any test may run: a worker that waits it out fails the test. */
const NEVER_POLLED_AGAIN = 600;

const payload = z.object({ v: z.literal(1), task: z.number().int() });
type Task = z.infer<typeof payload>;

const taskQueue = (
  name: string,
  consumer: { readonly localConcurrency: number; readonly pollingIntervalSeconds: number },
  retry: { readonly retryLimit: number; readonly retryDelaySeconds: number } = { retryLimit: 0, retryDelaySeconds: 1 },
) =>
  defineQueue<Task>({
    name: `fixture.${name}`,
    purpose: 'CI fixture: when a worker looks for its next job.',
    payload,
    policy: {
      expireInSeconds: 60,
      ...retry,
      retryBackoff: false,
      retentionSeconds: 3_600,
      deleteAfterSeconds: 3_600,
      deadLetter: false,
    },
    consumer,
  });

const alone = { localConcurrency: 1, pollingIntervalSeconds: NEVER_POLLED_AGAIN };
const backlogQueue = taskQueue('backlog', alone);
const pairQueue = taskQueue('pair', { ...alone, localConcurrency: 2 });
const orderQueue = taskQueue('order', { localConcurrency: 1, pollingIntervalSeconds: 0.5 });
const sharedQueue = taskQueue('shared', { ...alone, localConcurrency: 2 });
const sleepingQueue = taskQueue('sleeping', alone);
const rolledBackQueue = taskQueue('rolled-back', alone);
const openQueue = taskQueue('open', alone);
const retryQueue = taskQueue(
  'retry',
  { localConcurrency: 1, pollingIntervalSeconds: 0.5 },
  { retryLimit: 1, retryDelaySeconds: 2 },
);
const failingQueue = taskQueue('failing', alone, { retryLimit: 20, retryDelaySeconds: 0 });
const failingBacklogQueue = taskQueue('failing-backlog', alone, { retryLimit: 1, retryDelaySeconds: 3_600 });
const besideFailingQueue = taskQueue('beside-failing', alone);
const polledQueue = taskQueue('polled', { localConcurrency: 1, pollingIntervalSeconds: 0.5 });
const reconnectQueue = taskQueue('reconnect', alone);
const stopQueue = taskQueue('stop', alone);
const queues = [
  backlogQueue,
  pairQueue,
  orderQueue,
  sharedQueue,
  sleepingQueue,
  rolledBackQueue,
  openQueue,
  retryQueue,
  failingQueue,
  failingBacklogQueue,
  besideFailingQueue,
  polledQueue,
  reconnectQueue,
  stopQueue,
];

const waitFor = { timeout: 15_000, interval: 50 };

describe('when a worker looks for its next job (real pg-boss)', () => {
  let database: TestDatabase<Database>;
  let producer: ReturnType<typeof createBoss>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('jobs_drain_wake');
    const install = createBoss(database.settings, 'install', diagnostics);
    await install.start();
    await applyQueueDeclarations(install, queues);
    await install.stop({ graceful: false });
    producer = createBoss(database.settings, 'producer', diagnostics);
    await producer.start();
  });
  afterAll(async () => {
    await producer.stop({ graceful: false });
    await database.drop();
  });

  const send = (queue: { readonly name: string }, task: number) => producer.send(queue.name, { v: 1, task });

  const sendBacklog = async (queue: { readonly name: string }, count: number) => {
    for (let task = 1; task <= count; task += 1) await send(queue, task);
  };

  const states = async (queue: { readonly name: string }) =>
    Object.fromEntries(
      (
        await sql<{ state: string; count: number }>`
          select state::text, count(*)::int as count from pgboss.job where name = ${queue.name} group by state`.execute(
          database.db,
        )
      ).rows.map((row) => [row.state, row.count]),
    );

  /** The workers' connections that listen for notices: one for each running worker process. */
  const listeners = async () =>
    (
      await sql<{ pid: number; query: string }>`
        select pid, query from pg_stat_activity
        where datname = current_database() and pid <> pg_backend_pid()
          and (query like 'LISTEN "pgboss_%' or query like '%pg_listening_channels()%')`.execute(database.db)
    ).rows;

  async function withWorker(
    consumers: readonly JobConsumer<unknown>[],
    run: (worker: ReturnType<typeof createBoss>) => Promise<void>,
  ) {
    const worker = createBoss(database.settings, 'consumer', diagnostics);
    await worker.start();
    try {
      await startConsumers(worker, consumers, silent);
      await run(worker);
    } finally {
      await drainConsumers(worker, consumers.length, 5_000, silent);
    }
  }

  /** Every worker has looked once, found nothing and waits for its next poll. */
  const allAsleep = (worker: ReturnType<typeof createBoss>) =>
    expect
      .poll(() => worker.getWipData().every((each) => each.lastFetchedOn !== null && each.count === 0), waitFor)
      .toBe(true);

  it('takes a whole backlog without waiting out the polling interval between two jobs', async () => {
    await sendBacklog(backlogQueue, 12);
    const order: number[] = [];
    const consumer = jobConsumer(backlogQueue, ({ task }) => {
      order.push(task);
      return Promise.resolve();
    });
    await withWorker([consumer], async () => {
      await expect.poll(() => states(backlogQueue), waitFor).toEqual({ completed: 12 });
    });
    expect(order).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('keeps both workers of a queue busy, and never runs more than both', async () => {
    await sendBacklog(pairQueue, 12);
    let running = 0;
    let most = 0;
    let releasePartner: (() => void) | undefined;
    // Each job ends only together with a second one, so a worker that stopped looking stops the other as well.
    const consumer = jobConsumer(pairQueue, async () => {
      running += 1;
      most = Math.max(most, running);
      if (releasePartner) {
        releasePartner();
        releasePartner = undefined;
      } else {
        await new Promise<void>((resolve) => {
          releasePartner = resolve;
        });
      }
      running -= 1;
    });
    await withWorker([consumer], async () => {
      await expect.poll(() => states(pairQueue), waitFor).toEqual({ completed: 12 });
    });
    expect(most).toBe(2);
  });

  it('takes the jobs of a queue by priority, and then in the order they were sent', async () => {
    for (const [task, priority] of [0, 5, 0, 9, 5, 0].entries())
      await producer.send(orderQueue.name, { v: 1, task }, { priority });
    const order: number[] = [];
    const consumer = jobConsumer(orderQueue, ({ task }) => {
      order.push(task);
      return Promise.resolve();
    });
    await withWorker([consumer], async () => {
      await expect.poll(() => states(orderQueue), waitFor).toEqual({ completed: 6 });
    });
    expect(order).toEqual([3, 1, 4, 0, 2, 5]);
  });

  it('shares a backlog between two worker processes: each job once, each process within its own limit', async () => {
    await sendBacklog(sharedQueue, 40);
    const errors: unknown[] = [];
    const taken: number[] = [];
    const processes = [1, 2].map(() => {
      const load = { running: 0, most: 0, done: 0 };
      const consumer = jobConsumer(sharedQueue, async ({ task }) => {
        taken.push(task);
        load.running += 1;
        load.most = Math.max(load.most, load.running);
        // A round trip to the database, so that jobs overlap.
        await sql`select 1`.execute(database.db);
        load.running -= 1;
        load.done += 1;
      });
      const worker = createBoss(database.settings, 'consumer', {
        onError: (error) => errors.push(error),
        onWarning: () => undefined,
      });
      return { load, consumer, worker };
    });
    try {
      for (const { worker } of processes) await worker.start();
      await Promise.all(processes.map(({ worker, consumer }) => startConsumers(worker, [consumer], silent)));
      await expect.poll(() => states(sharedQueue), waitFor).toEqual({ completed: 40 });
      expect(taken.toSorted((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1));
      for (const { load } of processes) {
        expect(load.done).toBeGreaterThan(0);
        expect(load.most).toBeLessThanOrEqual(2);
      }

      // One notice makes all four workers look, and one of them finds the job.
      await Promise.all(processes.map(({ worker }) => allAsleep(worker)));
      const fetches = () => processes.flatMap(({ worker }) => worker.getWipData().map((each) => each.lastFetchedOn));
      const before = fetches();
      expect(before).toHaveLength(4);
      await send(sharedQueue, 41);
      await expect
        .poll(
          () => fetches().every((fetchedOn, index) => fetchedOn !== null && fetchedOn > (before[index] ?? 0)),
          waitFor,
        )
        .toBe(true);
      await expect.poll(() => states(sharedQueue), waitFor).toEqual({ completed: 41 });
      expect(taken.filter((task) => task === 41)).toHaveLength(1);
      expect(errors).toEqual([]);
    } finally {
      for (const { worker } of processes) await drainConsumers(worker, 1, 5_000, silent);
    }
  });

  /** A backlog of ten jobs that each ask the labelled fixture model once: the calls it got, and how the proposals ended. */
  async function runModelBacklog(roleId: string, requestsPerDay: number, scenario: FixtureScenario) {
    const person = await seedPerson(database.db);
    const model = fixtureModel(() => scenario);
    const { harness } = fixtureHarness(database.db, {
      model,
      settings: {
        ...fixtureSettings,
        caps: { ...fixtureSettings.caps, roleDefault: { requestsPerDay, tokensPerDay: 100_000_000 } },
      },
    });
    const ends: string[] = [];
    const queue = { ...fixtureModelQueue, consumer: { localConcurrency: 2, pollingIntervalSeconds: 0.5 } };
    const consumer = jobConsumer(queue, async ({ universeId, privacyEpoch, runId }, { signal }) => {
      const run = fixtureRun(systemAuthority(universeId, privacyEpoch), runId);
      const outcome = await harness.propose(
        { run, role: { ...echoRole, id: roleId }, context: fixtureContext },
        signal,
      );
      ends.push(outcome.kind);
    });
    const ids: string[] = [];
    for (let job = 1; job <= 10; job += 1) {
      const body = { v: 1, universeId: person.universeId, privacyEpoch: 1, runId: randomUUID() };
      ids.push((await producer.send(queue.name, body)) ?? '');
    }
    await withWorker([consumer], async () => {
      const open = async () =>
        (
          await sql`select 1 from pgboss.job where id = any(${ids}::uuid[]) and state <> 'completed'`.execute(
            database.db,
          )
        ).rows.length;
      await expect.poll(open, waitFor).toBe(0);
    });
    return { calls: model.calls.length, ends: ends.toSorted() };
  }

  it('stops a backlog of model jobs at the daily cap', async () => {
    const answer: FixtureScenario = { kind: 'success', text: '{"ok": true, "echo": "lantern"}' };
    expect(await runModelBacklog('fixture.capped', 3, answer)).toEqual({
      calls: 3,
      ends: [...Array<string>(7).fill('budget_exhausted'), ...Array<string>(3).fill('proposed')],
    });
  });

  it('stops a backlog of model jobs at the failure brake when the provider refuses every call', async () => {
    expect(await runModelBacklog('fixture.refused', 1_000, { kind: 'rate_limited' })).toEqual({
      calls: 5,
      ends: [...Array<string>(5).fill('failed'), ...Array<string>(5).fill('refused')],
    });
  });

  it('takes a job sent while the worker sleeps before its interval is over', async () => {
    const taken: number[] = [];
    const consumer = jobConsumer(sleepingQueue, ({ task }) => {
      taken.push(task);
      return Promise.resolve();
    });
    await withWorker([consumer], async (worker) => {
      await allAsleep(worker);
      await send(sleepingQueue, 1);
      await expect.poll(() => taken, waitFor).toEqual([1]);
    });
  });

  it('sends the notice with the commit of the transaction that sent the job, and none after a rollback', async () => {
    const enqueue = makeEnqueueInTransaction(producer);
    const taken: string[] = [];
    const consumers = [rolledBackQueue, openQueue, sleepingQueue].map((queue) =>
      jobConsumer(queue, () => {
        taken.push(queue.name);
        return Promise.resolve();
      }),
    );
    await withWorker(consumers, async (worker) => {
      await allAsleep(worker);
      // The channel pg-boss derives from its schema's name (`notifyChannelSql` in its plans).
      const channel = (
        await sql<{ name: string }>`
          select 'pgboss_' || left(encode(sha224('pgboss'::bytea), 'hex'), 24) as name`.execute(database.db)
      ).rows[0]?.name;
      const notices: string[] = [];
      const ear = new pg.Client({ connectionString: database.settings.url });
      ear.on('notification', (notice) => notices.push(notice.payload ?? ''));
      await ear.connect();
      try {
        await ear.query(`LISTEN ${quoteIdentifier(channel ?? '')}`);
        const rolledBack = database.db.transaction().execute(async (trx) => {
          await enqueue(trx, rolledBackQueue, { v: 1, task: 1 });
          throw new Error('FIXTURE_ROLLBACK');
        });
        await expect(rolledBack).rejects.toThrow('FIXTURE_ROLLBACK');
        await database.db.transaction().execute(async (trx) => {
          await enqueue(trx, openQueue, { v: 1, task: 1 });
          // Another job is committed and done while this transaction is still open.
          await send(sleepingQueue, 2);
          await expect.poll(() => taken, waitFor).toEqual([sleepingQueue.name]);
        });
        await expect.poll(() => taken, waitFor).toEqual([sleepingQueue.name, openQueue.name]);
        // Postgres delivers notices in the order of the commits.
        await expect.poll(() => notices, waitFor).toEqual([sleepingQueue.name, openQueue.name]);
      } finally {
        await ear.end();
      }
    });
  });

  it('keeps the delay of a retry, and polls for it', async () => {
    const startedAt: number[] = [];
    const consumer = jobConsumer(retryQueue, () => {
      startedAt.push(Date.now());
      return startedAt.length === 1 ? Promise.reject(new Error('FIXTURE_FAILS_ONCE')) : Promise.resolve();
    });
    await withWorker([consumer], async () => {
      await send(retryQueue, 1);
      await expect.poll(() => states(retryQueue), waitFor).toEqual({ completed: 1 });
    });
    const [first = 0, second = 0] = startedAt;
    expect(startedAt).toHaveLength(2);
    expect(second - first).toBeGreaterThanOrEqual(2_000);
  });

  /** A queue that works beside a failing one. Twenty jobs, one after the other, are time enough for many more attempts there. */
  function besideFailing() {
    let done = 0;
    const consumer = jobConsumer(besideFailingQueue, () => {
      done += 1;
      return Promise.resolve();
    });
    const workTwenty = async () => {
      for (let task = 1; task <= 20; task += 1) {
        await send(besideFailingQueue, task);
        await expect.poll(() => done, waitFor).toBe(task);
      }
    };
    return { consumer, workTwenty };
  }

  it('does not take a failing job again and again, even one without a retry delay', async () => {
    let failures = 0;
    const beside = besideFailing();
    const failing = jobConsumer(failingQueue, () => {
      failures += 1;
      return Promise.reject(new Error('FIXTURE_ALWAYS_FAILS'));
    });
    await withWorker([failing, beside.consumer], async (worker) => {
      await allAsleep(worker);
      await send(failingQueue, 1);
      await expect.poll(() => states(failingQueue), waitFor).toEqual({ retry: 1 });
      await beside.workTwenty();
      expect(failures).toBe(1);
    });
  });

  it('takes one more job of a failing backlog for a job sent while one fails, and leaves the rest', async () => {
    await sendBacklog(failingBacklogQueue, 4);
    const taken: number[] = [];
    const beside = besideFailing();
    const failing = jobConsumer(failingBacklogQueue, async ({ task }) => {
      taken.push(task);
      if (task === 1) await send(failingBacklogQueue, 5);
      throw new Error('FIXTURE_ALWAYS_FAILS');
    });
    await withWorker([failing, beside.consumer], async () => {
      await expect.poll(() => states(failingBacklogQueue), waitFor).toEqual({ retry: 2, created: 3 });
      await beside.workTwenty();
      expect(taken).toEqual([1, 2]);
    });
  });

  it('goes on by polling when the listener loses its connection, and hears notices again afterwards', async () => {
    const taken: string[] = [];
    const consumers = [polledQueue, reconnectQueue].map((queue) =>
      jobConsumer(queue, ({ task }) => {
        taken.push(`${queue.name} ${String(task)}`);
        return Promise.resolve();
      }),
    );
    const allowConnections = (allowed: boolean) =>
      withAdmin((client) =>
        client.query(`alter database ${quoteIdentifier(database.name)} with allow_connections ${String(allowed)}`),
      );
    await withWorker(consumers, async (worker) => {
      await allAsleep(worker);
      const [lost] = await listeners();
      expect(lost).toBeDefined();
      // The sender's connection is open from here on: it could not open one below.
      await send(polledQueue, 1);
      await expect.poll(() => taken, waitFor).toEqual([`${polledQueue.name} 1`]);
      // No new connection, so the listener stays away until the test lets it back.
      await allowConnections(false);
      try {
        await withAdmin((client) => client.query('select pg_terminate_backend($1)', [lost?.pid]));
        await expect.poll(listeners, waitFor).toEqual([]);
        await send(reconnectQueue, 1);
        await send(polledQueue, 2);
        await expect.poll(() => taken, waitFor).toEqual([`${polledQueue.name} 1`, `${polledQueue.name} 2`]);
        expect(await listeners()).toEqual([]);
      } finally {
        await allowConnections(true);
      }
      // Back again, it looks once for what it missed, and then hears the next notice.
      await expect.poll(() => taken, waitFor).toContain(`${reconnectQueue.name} 1`);
      await send(reconnectQueue, 2);
      await expect.poll(() => taken, waitFor).toContain(`${reconnectQueue.name} 2`);
    });
  });

  it('ends after the running job when it is stopped in the middle of a backlog', async () => {
    await sendBacklog(stopQueue, 10);
    let started = 0;
    let finish!: () => void;
    const mayFinish = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const consumer = jobConsumer(stopQueue, async () => {
      started += 1;
      if (started === 3) await mayFinish;
    });
    const worker = createBoss(database.settings, 'consumer', diagnostics);
    await worker.start();
    await startConsumers(worker, [consumer], silent);
    await expect.poll(() => started, waitFor).toBe(3);
    const stopped = drainConsumers(worker, 1, 10_000, silent);
    await expect.poll(() => worker.getWipData().map((each) => each.state), waitFor).toEqual(['stopping']);
    finish();
    await stopped;
    expect(started).toBe(3);
    expect(await states(stopQueue)).toEqual({ completed: 3, created: 7 });
  });

  it('turns notices on for a queue an older release created without them', async () => {
    const install = createBoss(database.settings, 'install', diagnostics);
    await install.start();
    try {
      await install.updateQueue(backlogQueue.name, { notify: false });
      expect(await install.getQueue(backlogQueue.name)).toMatchObject({ notify: false });
      await applyQueueDeclarations(install, queues);
      expect(await install.getQueue(backlogQueue.name)).toMatchObject({ notify: true });
    } finally {
      await install.stop({ graceful: false });
    }
  });
});
