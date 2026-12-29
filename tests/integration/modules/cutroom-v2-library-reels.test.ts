import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { composeReelOrders, postgresCutroomV2Ledger } from '@knowscroll/backend/modules/content/nest-providers';
import { RECIPES, RECIPE_KEYS } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { insertCutroomV2Reel } from '../support/cutroom-v2-reel.js';
import { claimsOf, resultFor, seedTwin } from '../support/cutroom-v2-twin.js';
import {
  makeClip,
  measureMp4,
  startFakeCutroomV2,
  type FakeCutroomV2,
  type FakeMp4,
} from '../support/fake-cutroom-v2.js';
import { storeStory } from '../support/story.js';

/**
 * A Reel for every library Scroll (#1063, D-517): the worker's library ordering picks the oldest admitted factual Scroll that has no Reel,
 * under a daily cap, a spend cap and a number of takes, and orders it through the same order every Reel goes through. Against a fake
 * cutroom-v2 with the real routes and rules, in a real PostgreSQL, each test in a database of its own. Nothing here calls an engine
 * or a provider and nothing is paid.
 */
const ffprobe =
  ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) => existsSync(path)) ??
  'ffprobe';
const limits = { dailyCap: 60, spendCapUsd: 31.8, takes: 2 } as const;
const DAY_MS = 24 * 3_600_000;

describe('a Reel for every library Scroll (fake cutroom-v2, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  let mediaRoot: string;
  let clipPath: string;
  let clip: FakeMp4;

  beforeAll(async () => {
    // The media store refuses a path that goes through a symbolic link, and a Mac's temporary folder does.
    root = await realpath(await mkdtemp(join(tmpdir(), 'ks-library-reels-')));
    mediaRoot = join(root, 'media');
    clipPath = join(root, 'clip.mp4');
    await makeClip(clipPath, 21);
    clip = await measureMp4(clipPath, ffprobe);
    fake = await startFakeCutroomV2();
  });
  afterAll(async () => {
    await fake.close();
    await rm(root, { recursive: true, force: true });
  });
  beforeEach(async () => {
    database = await createTestDatabase<Database>('library_reels');
    postsBefore = fake.posts.length;
  });
  afterEach(async () => {
    fake.setPostMode('ok');
    await database.drop();
  });

  const db = () => database.db;
  const ledger = () => postgresCutroomV2Ledger(db());
  /** The world's order port; `later` moves its clock (the caps and the rule that a failed recipe waits until tomorrow read it). */
  const orders = (later = 0, publishUnapproved = false) =>
    composeReelOrders(db(), {
      world: 'ci',
      origin: fake.url,
      token: fake.token,
      mediaRoot,
      ffprobePath: ffprobe,
      dispatchGraceMs: 0,
      publishUnapproved,
      now: () => new Date(Date.now() + later),
    });
  /** How many requests the fake received in this test: the fake is one for the whole file. */
  let postsBefore = 0;
  const posted = () => fake.posts.length - postsBefore;

  /** The twin Scroll of the next recipes, oldest first: one is created after the other. */
  const keys = RECIPE_KEYS.slice(0, 6);
  async function twins(count: number, claims = 8) {
    const made = [];
    for (const key of keys.slice(0, count)) {
      await seedTwin(db(), RECIPES[key], claimsOf(claims));
      made.push({ key, recipe: RECIPES[key] });
    }
    return made;
  }

  /** Ends the newest job at the fake as a finished one that cites the facts that were sent, and lets the queue's turn publish it. */
  async function publishNewest(over: Parameters<typeof resultFor>[3] = {}) {
    const job = [...fake.jobs.values()].at(-1)!;
    job.mp4Path = clipPath;
    const sent = JSON.parse(fake.posts.at(-1)!) as { facts: { id: string; text: string }[] };
    fake.finish(job.id, {
      result: resultFor({ jobId: job.id, requestId: job.requestId ?? '' }, sent.facts, clip, over),
    });
    return orders().followOpen();
  }
  /** Ends the newest job at the fake as a failed one, after the engine ran, and lets the queue's turn close it. */
  async function failNewest() {
    fake.finish([...fake.jobs.values()].at(-1)!.id, { failed: true });
    return orders().followOpen();
  }

  it('orders nothing when there is no Scroll that needs a Reel', async () => {
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'none' });
    expect(posted()).toBe(0);
  });

  it('orders the oldest admitted factual Scroll that has no Reel, one at a time, and the next one when its Reel is published', async () => {
    const [first, second] = await twins(2);
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: first!.key });
    expect(posted()).toBe(1);
    expect(await ledger().latestOfRecipe(first!.key)).toMatchObject({ state: 'accepted', origin: 'sent', take: 1 });
    // The engine holds a job: nothing is sent, however often it is asked.
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'busy' });
    expect(posted()).toBe(1);

    expect(await publishNewest()).toMatchObject({ kind: 'followed', outcome: { kind: 'published' } });
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: second!.key });
    expect(posted()).toBe(2);
    await publishNewest();
    // Both have their Reel: nothing is left.
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'none' });
    expect(posted()).toBe(2);
  });

  it('orders one for a story too, from the claims its paragraphs rest on', async () => {
    const recipe = RECIPES[keys[0]!];
    await storeStory(db(), { assetId: recipe.assetId, unit: recipe.explanationUnitId, topicId: recipe.topicId });
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: keys[0] });
    expect(await publishNewest()).toMatchObject({ kind: 'followed', outcome: { kind: 'published' } });
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'none' });
  });

  it('skips a Scroll that has a Reel, an old Cutroom one as well, and orders the next', async () => {
    const [held, second, third] = await twins(3);
    await insertCutroomV2Reel(
      db(),
      {
        twin: { assetId: held!.recipe.assetId, revision: 1, unit: held!.recipe.explanationUnitId },
        shots: [{ start_s: 0, end_s: 3, facts: ['c1'] }],
        recipe: held!.key,
      },
      held!.recipe,
      false,
    );
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: second!.key });
    await publishNewest();
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: third!.key });
  });

  it('does not count a test cut as a Reel, so the Scroll still gets one', async () => {
    const [only] = await twins(1);
    await insertCutroomV2Reel(
      db(),
      {
        twin: { assetId: only!.recipe.assetId, revision: 1, unit: only!.recipe.explanationUnitId },
        shots: [{ start_s: 0, end_s: 3, facts: ['c1'] }],
        recipe: only!.key,
        fixture: true,
      },
      only!.recipe,
      false,
    );
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: only!.key });
  });

  it('skips a Scroll the order itself refuses for good, sending nothing for it, and orders the next', async () => {
    const [thinKey, fineKey] = keys as [(typeof keys)[number], (typeof keys)[number]];
    // The first recipe has two claims (too few facts) and is the older; the second twin is whole.
    await seedTwin(db(), RECIPES[thinKey], claimsOf(2));
    await seedTwin(db(), RECIPES[fineKey], claimsOf(8));
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: fineKey });
    expect(posted()).toBe(1);
    expect(await ledger().latestOfRecipe(thinKey)).toBeUndefined();
  });

  it('leaves out a Scroll that is withdrawn, held at the review gate, or not a factual document', async () => {
    const [withdrawn, held, other, whole] = await twins(4);
    await sql`update content.assets set status = 'withdrawn' where id = ${withdrawn!.recipe.assetId}::uuid`.execute(
      db(),
    );
    await sql`insert into content.revision_reviews (asset_id, revision, state)
      values (${held!.recipe.assetId}::uuid, 1, 'held')`.execute(db());
    await sql`update content.asset_revisions set document = jsonb_set(document, '{framing,kind}', '"story"')
      where asset_id = ${other!.recipe.assetId}::uuid`.execute(db());
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: whole!.key });
    await publishNewest();
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'none' });
  });

  describe('the takes of one Scroll', () => {
    it('lets a Scroll whose job failed try again on a later day, and stops when its takes that ran the engine are used', async () => {
      const [only] = await twins(1);
      const twoTakes = { ...limits, takes: 2 };
      expect(await orders().orderNextLibraryReel(twoTakes)).toEqual({ kind: 'ordered', recipeKey: only!.key });
      expect(await failNewest()).toMatchObject({ kind: 'followed', outcome: { kind: 'failed', engineRan: true } });
      // The job was paid for and did not pass: the recipe waits for tomorrow, and nothing is sent today.
      expect(await orders().orderNextLibraryReel(twoTakes)).toEqual({ kind: 'none' });
      expect(posted()).toBe(1);

      expect(await orders(2 * DAY_MS).orderNextLibraryReel(twoTakes)).toEqual({
        kind: 'ordered',
        recipeKey: only!.key,
      });
      expect(await ledger().latestOfRecipe(only!.key)).toMatchObject({ take: 2 });
      await failNewest();
      // Two takes ran the engine: the Scroll is left alone, however many days pass.
      expect(await orders(4 * DAY_MS).orderNextLibraryReel(twoTakes)).toEqual({ kind: 'none' });
      expect(posted()).toBe(2);
    });

    it('goes on to the next Scroll once the first one used its takes, and never to a third take of the first', async () => {
      const [first, second] = await twins(2);
      const oneTake = { ...limits, takes: 1 };
      expect(await orders().orderNextLibraryReel(oneTake)).toEqual({ kind: 'ordered', recipeKey: first!.key });
      await failNewest();
      expect(await orders(2 * DAY_MS).orderNextLibraryReel(oneTake)).toEqual({
        kind: 'ordered',
        recipeKey: second!.key,
      });
      await failNewest();
      expect(await orders(4 * DAY_MS).orderNextLibraryReel(oneTake)).toEqual({ kind: 'none' });
      expect(posted()).toBe(2);
    });

    it('counts a request the engine turned away as a take, so a Scroll it keeps refusing is not sent again for ever', async () => {
      const [only] = await twins(1);
      fake.setPostMode('conflict');
      // The engine turns the request away each time: the turn ends with its answer, and after two takes nothing more is sent.
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'refused', code: 'engine_request_conflict' });
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'refused', code: 'engine_request_conflict' });
      expect(posted()).toBe(2);
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'none' });
      expect(posted()).toBe(2);
      expect(await ledger().latestOfRecipe(only!.key)).toMatchObject({ state: 'refused', take: 2, jobStatus: null });
    });

    it('ends the turn at once when the engine turns a request away: one request goes out, not one for every Scroll', async () => {
      await twins(5);
      fake.setPostMode('conflict');
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'refused', code: 'engine_request_conflict' });
      expect(posted()).toBe(1);
      const attempts = await sql<{ n: string }>`select count(*) as n from content.cutroom_v2_attempts`.execute(db());
      expect(Number(attempts.rows[0]!.n)).toBe(1);
    });
  });

  describe('the limits of the world', () => {
    it('stops at the daily cap of sent attempts, whoever ordered them, and goes on the next UTC day', async () => {
      await twins(2);
      const oneADay = { ...limits, dailyCap: 1 };
      expect(await orders().orderNextLibraryReel(oneADay)).toMatchObject({ kind: 'ordered' });
      await publishNewest();
      expect(await orders().orderNextLibraryReel(oneADay)).toEqual({ kind: 'capped', code: 'daily' });
      expect(posted()).toBe(1);
      expect(await orders(2 * DAY_MS).orderNextLibraryReel(oneADay)).toMatchObject({ kind: 'ordered' });
      expect(posted()).toBe(2);
    });

    it('orders nothing with a daily cap of 0 or a spend cap of 0', async () => {
      await twins(1);
      expect(await orders().orderNextLibraryReel({ ...limits, dailyCap: 0 })).toEqual({
        kind: 'capped',
        code: 'daily',
      });
      expect(await orders().orderNextLibraryReel({ ...limits, spendCapUsd: 0 })).toEqual({
        kind: 'capped',
        code: 'spend',
      });
      expect(posted()).toBe(0);
    });

    it('stops when what the world’s attempts cost reaches the spend cap, and goes on under a higher one', async () => {
      await twins(2);
      expect(await orders().orderNextLibraryReel(limits)).toMatchObject({ kind: 'ordered' });
      await publishNewest({ cost_usd: 0.5 });
      expect(await ledger().totalCostUsd()).toBe(0.5);
      expect(await orders().orderNextLibraryReel({ ...limits, spendCapUsd: 0.5 })).toEqual({
        kind: 'capped',
        code: 'spend',
      });
      expect(posted()).toBe(1);
      expect(await orders().orderNextLibraryReel({ ...limits, spendCapUsd: 0.51 })).toMatchObject({ kind: 'ordered' });
      expect(posted()).toBe(2);
    });

    it('counts the attempts of the day from the ledger, so a restart does not reset them', async () => {
      await twins(1);
      const today = new Date().toISOString().slice(0, 10);
      expect(await ledger().attemptsSentOn(today)).toBe(0);
      await orders().orderNextLibraryReel(limits);
      expect(await ledger().attemptsSentOn(today)).toBe(1);
      expect(await ledger().attemptsSentOn(new Date(Date.now() + 2 * DAY_MS).toISOString().slice(0, 10))).toBe(0);
    });
  });

  describe('a failing engine', () => {
    /** Orders the next Scroll and ends its job as failed (no cost on record). */
    async function failedJob(later = 0) {
      expect(await orders(later).orderNextLibraryReel(limits)).toMatchObject({ kind: 'ordered' });
      await failNewest();
    }

    it('reaches the spend cap although a failed job has no cost on record: each counts at $0.6', async () => {
      await twins(4);
      await failedJob();
      await failedJob();
      expect(await ledger().totalCostUsd()).toBeCloseTo(1.2, 4);
      expect(await orders().orderNextLibraryReel({ ...limits, spendCapUsd: 1 })).toEqual({
        kind: 'capped',
        code: 'spend',
      });
      expect(posted()).toBe(2);
    });

    it('stops after five failed jobs in a row, for the rest of the UTC day', async () => {
      await twins(6);
      for (let n = 0; n < 5; n++) await failedJob();
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'capped', code: 'failures' });
      expect(posted()).toBe(5);
    });

    it('is not stopped when a job in between made a Reel', async () => {
      await twins(6);
      await failedJob();
      await failedJob();
      expect(await orders().orderNextLibraryReel(limits)).toMatchObject({ kind: 'ordered' });
      await publishNewest();
      await failedJob();
      await failedJob();
      // The last five that ran the engine hold a published one: the streak is broken.
      expect(await orders().orderNextLibraryReel(limits)).toMatchObject({ kind: 'ordered' });
      expect(posted()).toBe(6);
    });

    it('counts requests the engine turned away toward the five in a row, so a bad token stops it for the day', async () => {
      await twins(6);
      fake.setPostMode('conflict');
      for (let n = 0; n < 5; n++)
        expect(await orders().orderNextLibraryReel(limits)).toEqual({
          kind: 'refused',
          code: 'engine_request_conflict',
        });
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'capped', code: 'failures' });
      expect(posted()).toBe(5);
    });

    it('is not stopped by failures of yesterday: it picks up on the next UTC day by itself', async () => {
      await twins(6);
      for (let n = 0; n < 5; n++) await failedJob();
      expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'capped', code: 'failures' });
      expect(await orders(2 * DAY_MS).orderNextLibraryReel(limits)).toMatchObject({ kind: 'ordered' });
    });
  });

  it('goes on to the next Scroll when the oldest one has a finished attempt that is held (its file is not there yet)', async () => {
    const [first, second] = await twins(2);
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: first!.key });
    const job = [...fake.jobs.values()].at(-1)!;
    const sent = JSON.parse(fake.posts.at(-1)!) as { facts: { id: string; text: string }[] };
    // The job is done and its result is there, but the engine has no file to serve: the copy is held, and nothing is in flight.
    fake.finish(job.id, { result: resultFor({ jobId: job.id, requestId: job.requestId ?? '' }, sent.facts, clip) });
    expect(await orders().followOpen()).toMatchObject({ outcome: { kind: 'waiting', code: 'mp4_absent' } });
    expect(await ledger().inFlight()).toBeUndefined();
    expect(await orders().orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: second!.key });
    expect(posted()).toBe(2);
  });

  it('publishes a cut the engine did not approve once the world allows it, so the Scroll has its Reel', async () => {
    const [first, second] = await twins(2);
    expect(await orders(0, true).orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: first!.key });
    const job = [...fake.jobs.values()].at(-1)!;
    job.mp4Path = clipPath;
    const sent = JSON.parse(fake.posts.at(-1)!) as { facts: { id: string; text: string }[] };
    fake.finish(job.id, {
      result: resultFor({ jobId: job.id, requestId: job.requestId ?? '' }, sent.facts, clip, {
        approved: false,
        blocking_fails: ['same_view'],
      }),
    });
    expect(await orders(0, true).followOpen()).toMatchObject({ outcome: { kind: 'published' } });
    expect(await orders(0, true).orderNextLibraryReel(limits)).toEqual({ kind: 'ordered', recipeKey: second!.key });
  });
});
