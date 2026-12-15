import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  composeCutroomV2Operator,
  cutroomV2Client,
  postgresCutroomV2Ledger,
} from '@knowscroll/backend/modules/content/nest-providers';
import { RECIPES, RECIPE_KEYS } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { claimsOf, resultFor, seedTwin } from '../support/cutroom-v2-twin.js';
import {
  makeClip,
  measureMp4,
  startFakeCutroomV2,
  type FakeCutroomV2,
  type FakeMp4,
} from '../support/fake-cutroom-v2.js';

/**
 * Ordering Reels from cutroom-v2 (#912, #906, D-464, D-465, D-473, D-474): the twin Scroll's claims become one POST whose exact bytes
 * are on record first, against a fake cutroom-v2 with the real routes and rules, in a real PostgreSQL. Nothing here calls an
 * engine or a provider and nothing is paid.
 */
const ffprobe =
  ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) => existsSync(path)) ??
  'ffprobe';

describe('ordering a Reel from cutroom-v2 (fake server, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  let clipPath: string;
  let clip: FakeMp4;
  const events: { event: string; fields: unknown }[] = [];
  const logEvent = vi.fn((event: string, fields: unknown) => void events.push({ event, fields })) as never;
  /** Each test takes the next recipe: an order is one for each twin revision, and a twin is a recipe's. */
  let next = 0;
  const nextRecipeKey = () => RECIPE_KEYS[next++]!;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('cutroom_v2_order');
    root = await mkdtemp(join(tmpdir(), 'ks-cutroom-v2-order-'));
    clipPath = join(root, 'clip.mp4');
    await makeClip(clipPath, 21);
    clip = await measureMp4(clipPath, ffprobe);
    fake = await startFakeCutroomV2();
  });
  afterAll(async () => {
    await fake.close();
    await database.drop();
    await rm(root, { recursive: true, force: true });
  });
  afterEach(async () => {
    fake.setPostMode('ok');
    fake.onPost = undefined;
    // Leave nothing in flight for the next test (one job at a time, D-473).
    const ledger = postgresCutroomV2Ledger(db());
    for (let open = await ledger.inFlight(); open !== undefined; open = await ledger.inFlight()) {
      if (open.state === 'dispatched') await ledger.advance(open.id, { kind: 'unknown', code: 'test_cleanup' });
      if (open.state === 'dispatched' || open.state === 'unknown')
        await ledger.advance(open.id, { kind: 'written_off', reason: 'test cleanup' });
      else await ledger.finish(open.id, { status: 'failed', code: 'cost_not_reported' });
    }
  });

  const db = () => database.db;
  const ledger = () => postgresCutroomV2Ledger(db());
  const operator = (
    options: { world?: string; dispatchGraceMs?: number; postTimeoutMs?: number; token?: string } = {},
  ) =>
    composeCutroomV2Operator(db(), {
      world: options.world ?? 'ci',
      origin: fake.url,
      token: options.token ?? fake.token,
      mediaRoot: join(root, 'media'),
      ffprobePath: ffprobe,
      logEvent,
      dispatchGraceMs: options.dispatchGraceMs ?? 0,
      ...(options.postTimeoutMs === undefined ? {} : { postTimeoutMs: options.postTimeoutMs }),
    });
  /** A recipe with its twin Scroll, claims as given. */
  async function twinOf(claims = claimsOf(8)) {
    const key = nextRecipeKey();
    await seedTwin(db(), RECIPES[key], claims);
    return { key, recipe: RECIPES[key], claims };
  }
  const posts = () => fake.posts.length;
  const row = async (attemptId: string) =>
    (
      await sql<
        Record<string, unknown>
      >`select * from content.cutroom_v2_attempts where id = ${attemptId}::uuid`.execute(db())
    ).rows[0]!;
  const orderCount = async () =>
    Number((await sql<{ n: string }>`select count(*) as n from content.cutroom_v2_orders`.execute(db())).rows[0]!.n);

  describe('order', () => {
    it('freezes the twin’s claims, stores the exact bytes before the POST, and sends them once', async () => {
      const { key, recipe } = await twinOf();
      let seen: { state: string; bytes: string } | undefined;
      fake.onPost = async (body) => {
        const found = await sql<{ state: string; request_utf8: string }>`select state, request_utf8
          from content.cutroom_v2_attempts where request_utf8 = ${body}`.execute(db());
        seen =
          found.rows[0] === undefined ? undefined : { state: found.rows[0].state, bytes: found.rows[0].request_utf8 };
      };
      const before = posts();
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'accepted', attempt: { state: 'accepted', take: 1 } });
      if (ordered.kind !== 'accepted') return;

      // At the moment the engine received it, the very same bytes were committed on an attempt that was dispatched (not yet answered).
      expect(posts()).toBe(before + 1);
      expect(seen).toEqual({ state: 'dispatched', bytes: fake.posts.at(-1) });
      const body = JSON.parse(fake.posts.at(-1)!) as Record<string, unknown>;
      expect(body).not.toHaveProperty('seconds');
      expect(body).toEqual({
        request: '[CI] A twin Scroll. A promise of ten or more characters.',
        max_seconds: 119,
        request_id: ordered.attempt.requestId,
        facts: claimsOf(8).map((claim) => ({ id: claim.claimId, text: claim.statement })),
        research: false,
      });
      expect(ordered.attempt.requestId).toMatch(/^ks-ci-[0-9a-f]{32}$/);
      expect(await row(ordered.attempt.attemptId)).toMatchObject({
        state: 'accepted',
        origin: 'sent',
        request_utf8: fake.posts.at(-1),
        job_id: ordered.attempt.jobId,
        take: 1,
      });
      const order = await ledger().readOrder(ordered.orderId);
      expect(order).toMatchObject({
        recipeKey: key,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        research: false,
        fixture: false,
      });
      expect(order?.facts).toHaveLength(8);
      // The engine is asked if it is up first, then the one POST.
      expect(fake.calls.slice(-2)).toEqual(['GET /health', 'POST /reels']);
    });

    it('sends only documented and synthesis claims, and refuses too_few_facts under six, sending nothing and keeping no order', async () => {
      const { key } = await twinOf(
        claimsOf(8, [
          'documented',
          'interpretation',
          'synthesis',
          'interpretation',
          'documented',
          'documented',
          'interpretation',
          'documented',
        ]),
      );
      const before = { posts: posts(), orders: await orderCount() };
      expect(await operator().order({ recipeKey: key })).toEqual({ kind: 'refused', code: 'too_few_facts' });
      expect(posts()).toBe(before.posts);
      expect(await orderCount()).toBe(before.orders);
      // Five of the eight rest on a statement the Scroll documents or synthesises; one more makes six.
      const six = await twinOf(claimsOf(6, ['documented', 'synthesis']));
      const ordered = await operator().order({ recipeKey: six.key });
      expect(ordered).toMatchObject({ kind: 'accepted' });
      expect((JSON.parse(fake.posts.at(-1)!) as { facts: unknown[] }).facts).toHaveLength(6);
    });

    it('leaves out a claim the engine cannot take as it is, and never cuts one', async () => {
      const claims = [
        ...claimsOf(7),
        { claimId: 'long', statement: 'x'.repeat(601), truthState: 'documented' },
        { claimId: 'bad id!', statement: 'Fine.', truthState: 'documented' },
      ];
      const { key } = await twinOf(claims);
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'accepted' });
      const sent = (JSON.parse(fake.posts.at(-1)!) as { facts: { id: string }[] }).facts;
      expect(sent.map((fact) => fact.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']);
    });

    it('refuses an unknown recipe, a recipe whose Scroll is not served, a world that may not order, and an engine that does not answer', async () => {
      const orders = await orderCount();
      expect(await operator().order({ recipeKey: 'no-such-recipe' })).toEqual({
        kind: 'refused',
        code: 'recipe_unknown',
      });
      // A recipe whose twin Scroll was never written.
      expect(await operator().order({ recipeKey: nextRecipeKey() })).toEqual({ kind: 'refused', code: 'twin_missing' });
      const { key } = await twinOf();
      expect(await operator({ world: 'live' }).order({ recipeKey: key })).toEqual({ kind: 'refused', code: 'world' });
      expect(await operator({ token: 'a-token-the-fake-does-not-know-0123456789' }).order({ recipeKey: key })).toEqual({
        kind: 'refused',
        code: 'engine_down',
      });
      expect(await orderCount()).toBe(orders);
    });

    it('refuses engine_busy while another request is dispatched, running or unknown, and sends nothing', async () => {
      const first = await twinOf();
      const second = await twinOf();
      const ordered = await operator().order({ recipeKey: first.key });
      expect(ordered.kind).toBe('accepted');
      const before = posts();
      expect(await operator().order({ recipeKey: second.key })).toEqual({ kind: 'refused', code: 'engine_busy' });
      expect(posts()).toBe(before);
      // Still busy while it is unknown.
      if (ordered.kind !== 'accepted') return;
      await ledger().finish(ordered.attempt.attemptId, { status: 'failed', code: 'cost_not_reported' });
      expect(await operator().order({ recipeKey: second.key })).toMatchObject({ kind: 'accepted' });
      fake.setPostMode('drop');
      const third = await twinOf();
      await ledger().finish((await ledger().inFlight())!.id, { status: 'failed', code: 'cost_not_reported' });
      expect(await operator().order({ recipeKey: third.key })).toMatchObject({ kind: 'unknown' });
      const fourth = await twinOf();
      fake.setPostMode('ok');
      expect(await operator().order({ recipeKey: fourth.key })).toEqual({ kind: 'refused', code: 'engine_busy' });
    });

    it('is one order for a twin revision: a second order is in_progress while it runs, and refused once it is published', async () => {
      const { key } = await twinOf();
      const first = await operator().order({ recipeKey: key });
      if (first.kind !== 'accepted') throw new Error('order refused');
      const before = posts();
      expect(await operator().order({ recipeKey: key })).toMatchObject({ kind: 'refused', code: 'in_progress' });
      expect(posts()).toBe(before);
      const order = (await ledger().readOrder(first.orderId))!;
      const job = first.attempt.jobId!;
      fake.jobs.get(job)!.mp4Path = clipPath;
      fake.finish(job, { result: resultFor({ jobId: job, requestId: first.attempt.requestId }, order.facts, clip) });
      expect(await operator().follow({ attemptId: first.attempt.attemptId })).toMatchObject({ kind: 'published' });
      expect(await operator().order({ recipeKey: key })).toMatchObject({ kind: 'refused', code: 'already_published' });
      expect(posts()).toBe(before);
    });

    it('sends a research order with no facts and `research: true`, for a Reel with a unit of its own', async () => {
      const { key } = await twinOf(claimsOf(3));
      const ordered = await operator().order({ recipeKey: key, research: true, template: 'breakdown-explainer' });
      expect(ordered).toMatchObject({ kind: 'accepted' });
      if (ordered.kind !== 'accepted') return;
      const body = JSON.parse(fake.posts.at(-1)!) as Record<string, unknown>;
      expect(body).toMatchObject({ research: true, template: 'breakdown-explainer', max_seconds: 119 });
      expect(body).not.toHaveProperty('facts');
      expect(body).not.toHaveProperty('seconds');
      const order = (await ledger().readOrder(ordered.orderId))!;
      expect(order).toMatchObject({ research: true, facts: [], explanationUnitId: `cutroom-v2-research-${order.id}` });
    });

    it('records a 409 as refused and keeps the order for a later take, which has a new request id', async () => {
      const { key } = await twinOf();
      fake.setPostMode('conflict');
      const refused = await operator().order({ recipeKey: key });
      expect(refused).toMatchObject({
        kind: 'refused',
        code: 'request_conflict',
        attempt: { state: 'refused', take: 1 },
      });
      if (refused.kind !== 'refused' || refused.attempt === undefined) return;
      expect(await row(refused.attempt.attemptId)).toMatchObject({
        state: 'refused',
        outcome_code: 'request_conflict',
      });
      fake.setPostMode('ok');
      const again = await operator().order({ recipeKey: key });
      expect(again).toMatchObject({ kind: 'accepted', attempt: { take: 2 } });
      if (again.kind !== 'accepted') return;
      expect(again.attempt.requestId).not.toBe(refused.attempt.requestId);
    });

    it('sends the stored bytes of an attempt that was reserved but never sent, rather than new ones', async () => {
      const { key, recipe } = await twinOf();
      const order = await ledger().ensureOrder({
        recipeKey: key,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts: claimsOf(8).map((claim) => ({ id: claim.claimId, text: claim.statement })),
        requestText: 'x',
        fixture: false,
      });
      const requestId = `ks-ci-${'a'.repeat(32)}`;
      const bytes = JSON.stringify({ request: 'x', facts: order.facts, research: false, request_id: requestId });
      await ledger().reserve({ orderId: order.id, requestId, requestUtf8: bytes });
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'accepted', attempt: { requestId, take: 1 } });
      expect(fake.posts.at(-1)).toBe(bytes);
    });

    it('sends the stored bytes of an order made before D-502, `seconds: 45` and all, unchanged', async () => {
      const { key, recipe } = await twinOf();
      const order = await ledger().ensureOrder({
        recipeKey: key,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts: claimsOf(8).map((claim) => ({ id: claim.claimId, text: claim.statement })),
        requestText: 'x',
        fixture: false,
      });
      const requestId = `ks-ci-${'9'.repeat(32)}`;
      const bytes = JSON.stringify({
        request: 'x',
        seconds: 45,
        max_seconds: 119,
        request_id: requestId,
        facts: order.facts,
        research: false,
      });
      await ledger().reserve({ orderId: order.id, requestId, requestUtf8: bytes });
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'accepted', attempt: { requestId, take: 1 } });
      expect(fake.posts.at(-1)).toBe(bytes);
      expect(JSON.parse(fake.posts.at(-1)!)).toMatchObject({ seconds: 45, max_seconds: 119 });
    });
  });

  describe('two operators at once (D-473)', () => {
    const order = () => async (key: string, recipe: Awaited<ReturnType<typeof twinOf>>['recipe']) =>
      ledger().ensureOrder({
        recipeKey: key,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts: claimsOf(8).map((claim) => ({ id: claim.claimId, text: claim.statement })),
        requestText: 'x',
        fixture: false,
      });

    it('lets one of two reservations of the same take stand: the database refuses the second', async () => {
      const { key, recipe } = await twinOf();
      const stored = await order()(key, recipe);
      const first = await ledger().reserve({
        orderId: stored.id,
        take: 1,
        requestId: `ks-ci-${'c'.repeat(32)}`,
        requestUtf8: '{}',
      });
      const second = await ledger().reserve({
        orderId: stored.id,
        take: 1,
        requestId: `ks-ci-${'d'.repeat(32)}`,
        requestUtf8: '{}',
      });
      expect(first).toMatchObject({ take: 1 });
      expect(second).toBeUndefined();
    });

    it('lets one sent request be in flight in the world: the database refuses a second dispatch', async () => {
      const a = await twinOf();
      const b = await twinOf();
      const orderA = await order()(a.key, a.recipe);
      const orderB = await order()(b.key, b.recipe);
      const first = (await ledger().reserve({
        orderId: orderA.id,
        take: 1,
        requestId: `ks-ci-${'e'.repeat(32)}`,
        requestUtf8: '{}',
      }))!;
      const second = (await ledger().reserve({
        orderId: orderB.id,
        take: 1,
        requestId: `ks-ci-${'f'.repeat(32)}`,
        requestUtf8: '{}',
      }))!;
      expect(await ledger().dispatch(first.id)).toMatchObject({ state: 'dispatched' });
      expect(await ledger().dispatch(second.id)).toBe('busy');
      expect((await row(second.id))['state']).toBe('reserved');
      // Freed once the first is closed.
      await ledger().advance(first.id, { kind: 'unknown', code: 'no_answer' });
      expect(await ledger().dispatch(second.id)).toBe('busy');
      await ledger().advance(first.id, { kind: 'written_off', reason: 'test' });
      expect(await ledger().dispatch(second.id)).toMatchObject({ state: 'dispatched' });
    });

    it('sends one POST when the same recipe is ordered by two operators at once, and keeps one attempt', async () => {
      const { key } = await twinOf();
      const before = posts();
      const results = await Promise.all([operator().order({ recipeKey: key }), operator().order({ recipeKey: key })]);
      expect(posts()).toBe(before + 1);
      expect(results.filter((result) => result.kind === 'accepted')).toHaveLength(1);
      expect(results.filter((result) => result.kind === 'refused')).toHaveLength(1);
      const attempts = await sql<{ n: string }>`select count(*) as n from content.cutroom_v2_attempts a
        join content.cutroom_v2_orders o on o.id = a.order_id where o.recipe_key = ${key}`.execute(db());
      expect(Number(attempts.rows[0]!.n)).toBe(1);
    });

    it('sends one POST when two recipes are ordered at once, and the other is engine_busy', async () => {
      const a = await twinOf();
      const b = await twinOf();
      const before = posts();
      const results = await Promise.all([
        operator().order({ recipeKey: a.key }),
        operator().order({ recipeKey: b.key }),
      ]);
      expect(posts()).toBe(before + 1);
      expect(results.map((result) => result.kind).sort()).toEqual(['accepted', 'refused']);
      expect(results.find((result) => result.kind === 'refused')).toMatchObject({ code: 'engine_busy' });
    });
  });

  describe('a request whose answer never came', () => {
    it('is unknown, and a lookup by request id finds the job when the engine had received it (connection dropped)', async () => {
      const { key } = await twinOf();
      fake.setPostMode('accept-then-drop');
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'unknown', code: 'no_answer', attempt: { state: 'unknown' } });
      if (ordered.kind !== 'unknown') return;
      const before = posts();
      expect(await operator().follow({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'running',
        attempt: { state: 'accepted' },
      });
      expect(posts()).toBe(before);
    });

    it('is unknown after a real timeout, and the lookup reconciles it without sending anything', async () => {
      const { key } = await twinOf();
      fake.setPostMode('accept-then-hang');
      const started = Date.now();
      const ordered = await operator({ postTimeoutMs: 300 }).order({ recipeKey: key });
      expect(Date.now() - started).toBeLessThan(5000);
      expect(ordered).toMatchObject({ kind: 'unknown', code: 'no_answer' });
      if (ordered.kind !== 'unknown') return;
      expect(await row(ordered.attempt.attemptId)).toMatchObject({
        state: 'unknown',
        outcome_code: 'no_answer',
        job_id: null,
      });
      fake.setPostMode('ok');
      const before = posts();
      expect(await operator().follow({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'running',
        attempt: { state: 'accepted' },
      });
      expect(posts()).toBe(before);
    });

    it('stays unknown on a 5xx; follow never resends; resend looks up first, and sends the identical bytes under the same request id after a 404', async () => {
      const { key } = await twinOf();
      fake.setPostMode('error');
      const ordered = await operator().order({ recipeKey: key });
      expect(ordered).toMatchObject({ kind: 'unknown' });
      if (ordered.kind !== 'unknown') return;
      const { attemptId, requestId } = ordered.attempt;
      fake.setPostMode('drop');
      const after = posts();
      expect(await operator().follow({ attemptId })).toMatchObject({ kind: 'unknown', code: 'unknown_not_found' });
      expect(posts()).toBe(after);

      // The lookup answered 404, so the stored bytes go again: the same bytes, the same request id.
      fake.setPostMode('ok');
      const lookups = fake.calls.filter((call) => call.includes('/by-request/')).length;
      const resent = await operator().resend({ attemptId });
      expect(resent).toMatchObject({ kind: 'accepted', attempt: { state: 'accepted', requestId } });
      expect(fake.calls.filter((call) => call.includes('/by-request/')).length).toBe(lookups + 1);
      expect(fake.posts).toHaveLength(after + 1);
      expect(fake.posts.at(-1)).toBe(fake.posts.at(-2));
      expect(fake.posts.at(-1)).toBe((await row(attemptId))['request_utf8']);
      expect((JSON.parse(fake.posts.at(-1)!) as { request_id: string }).request_id).toBe(requestId);
    });

    it('is not resent when the engine has the job: resend adopts it', async () => {
      const { key } = await twinOf();
      fake.setPostMode('accept-then-drop');
      const ordered = await operator().order({ recipeKey: key });
      if (ordered.kind !== 'unknown') throw new Error('expected unknown');
      const before = posts();
      expect(await operator().resend({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'accepted',
        attempt: { state: 'accepted' },
      });
      expect(posts()).toBe(before);
    });

    it('is not resent while the lookup itself cannot be answered, and only an unknown attempt can be resent', async () => {
      const { key } = await twinOf();
      fake.setPostMode('drop');
      const ordered = await operator().order({ recipeKey: key });
      if (ordered.kind !== 'unknown') throw new Error('expected unknown');
      const before = posts();
      expect(
        await operator({ token: 'a-token-the-fake-does-not-know-0123456789' }).resend({
          attemptId: ordered.attempt.attemptId,
        }),
      ).toMatchObject({ kind: 'held', code: 'engine_unreachable' });
      expect(posts()).toBe(before);
      await operator().writeOff({ attemptId: ordered.attempt.attemptId, reason: 'cli:test: let go' });
      expect(await operator().resend({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'refused',
        code: 'not_unknown',
      });
      expect(await operator().resend({ attemptId: '00000000-0000-4000-8000-000000000000' })).toMatchObject({
        kind: 'refused',
        code: 'no_attempt',
      });
    });

    it('leaves a resend that the engine refuses unknown, for the operator to write off', async () => {
      const { key } = await twinOf();
      fake.setPostMode('drop');
      const ordered = await operator().order({ recipeKey: key });
      if (ordered.kind !== 'unknown') throw new Error('expected unknown');
      fake.setPostMode('conflict');
      expect(await operator().resend({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'refused',
        code: 'request_conflict',
        attempt: { state: 'unknown' },
      });
    });

    it('is not decided by follow while the dispatch is younger than the POST timeout plus a margin', async () => {
      const { key, recipe } = await twinOf();
      const order = await ledger().ensureOrder({
        recipeKey: key,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts: claimsOf(8).map((claim) => ({ id: claim.claimId, text: claim.statement })),
        requestText: 'x',
        fixture: false,
      });
      const reserved = (await ledger().reserve({
        orderId: order.id,
        requestId: `ks-ci-${'b'.repeat(32)}`,
        requestUtf8: '{}',
      }))!;
      await ledger().advance(reserved.id, { kind: 'dispatching' });
      const lookups = fake.calls.filter((call) => call.includes('/by-request/')).length;
      // As a `follow` that runs while an `order` is still waiting for its POST's answer (the default age threshold is 30 s).
      expect(await operator({ dispatchGraceMs: 30_000 }).follow({ attemptId: reserved.id })).toMatchObject({
        kind: 'held',
        code: 'dispatch_in_progress',
        attempt: { state: 'dispatched' },
      });
      expect(fake.calls.filter((call) => call.includes('/by-request/')).length).toBe(lookups);
      expect((await row(reserved.id))['state']).toBe('dispatched');
      // Once it is older than that, the intent left behind is unknown.
      await new Promise((done) => setTimeout(done, 60));
      expect(await operator({ dispatchGraceMs: 30 }).follow({ attemptId: reserved.id })).toMatchObject({
        kind: 'unknown',
        code: 'unknown_not_found',
        attempt: { state: 'unknown' },
      });
    });
  });

  describe('a finished job', () => {
    it('holds a cut whose Scroll changed after the order (twin_changed), and publishes it when the Scroll is as it was', async () => {
      const { key, recipe } = await twinOf();
      const ordered = await operator().order({ recipeKey: key });
      if (ordered.kind !== 'accepted') throw new Error('order refused');
      const order = (await ledger().readOrder(ordered.orderId))!;
      const job = ordered.attempt.jobId!;
      fake.jobs.get(job)!.mp4Path = clipPath;
      fake.finish(job, { result: resultFor({ jobId: job, requestId: ordered.attempt.requestId }, order.facts, clip) });
      await sql`update content.assets set revision = 2 where id = ${recipe.assetId}::uuid`.execute(db());
      expect(await operator().follow({ attemptId: ordered.attempt.attemptId })).toMatchObject({
        kind: 'held',
        code: 'twin_changed',
      });
      expect(await row(ordered.attempt.attemptId)).toMatchObject({
        publish_code: 'twin_changed',
        asset_id: null,
        cost_usd: '0.4321',
      });
      await sql`update content.assets set revision = 1 where id = ${recipe.assetId}::uuid`.execute(db());
      expect(await operator().follow({ attemptId: ordered.attempt.attemptId })).toMatchObject({ kind: 'published' });
    });
  });
});

describe('the client', () => {
  it('sends one POST per call and has the engine answer the same job for the same bytes, and 409 for another body', async () => {
    const fake = await startFakeCutroomV2();
    try {
      const client = cutroomV2Client({ origin: fake.url, token: fake.token });
      const bytes = JSON.stringify({ request: 'x', request_id: 'ks-ci-1', facts: [], research: false });
      const first = await client.order(bytes);
      const again = await client.order(bytes);
      expect(first.kind).toBe('accepted');
      expect(again).toEqual(first);
      expect(
        await client.order(JSON.stringify({ request: 'y', request_id: 'ks-ci-1', facts: [], research: false })),
      ).toEqual({
        kind: 'refused',
        code: 'request_conflict',
      });
      expect(
        await cutroomV2Client({ origin: fake.url, token: 'a-token-the-fake-does-not-know-0123456789' }).order(bytes),
      ).toEqual({
        kind: 'refused',
        code: 'unauthorized',
      });
      expect(fake.jobs.size).toBe(1);
    } finally {
      await fake.close();
    }
  });
});
