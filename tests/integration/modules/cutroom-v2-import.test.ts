import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createDatabase } from '@knowscroll/backend/infrastructure/postgres';
import {
  composeCutroomV2Operator,
  makeMediaAccess,
  postgresCutroomV2Ledger,
} from '@knowscroll/backend/modules/content/nest-providers';
import { RECIPES, RECIPE_KEYS } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { databaseUrl, quoteIdentifier, withAdmin } from '../support/admin.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  makeClip,
  measureMp4,
  startFakeCutroomV2,
  type FakeCutroomV2,
  type FakeMp4,
  type FakeResult,
} from '../support/fake-cutroom-v2.js';
import { seedPerson } from '../support/fixtures.js';
import { scrollUseCases, textCapabilities } from '../support/scroll.js';

/**
 * Reels from cutroom-v2 (#911, #906): follow a finished job, copy and publish an approved cut, against a fake cutroom-v2 that has the
 * real routes and rules, in a real PostgreSQL. The clips are small ffmpeg-made 30 fps files; nothing here calls an engine or a provider.
 */
const ffprobe =
  ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) => existsSync(path)) ??
  'ffprobe';
const RECIPE_KEY = RECIPE_KEYS[0]!;
const recipe = RECIPES[RECIPE_KEY];
/** A second recipe, for the test cuts: a fixture order and a real one cannot share a twin. */
const FIXTURE_RECIPE_KEY = RECIPE_KEYS[1]!;
const fixtureRecipe = RECIPES[FIXTURE_RECIPE_KEY];
const MIB = 1024 * 1024;

describe('Reels from cutroom-v2 (fake server, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  let mediaRoot: string;
  let clip: FakeMp4;
  let clipPath: string;
  const events: { event: string; fields: unknown }[] = [];
  const logEvent = vi.fn((event: string, fields: unknown) => void events.push({ event, fields })) as never;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('cutroom_v2_import');
    root = await mkdtemp(join(tmpdir(), 'ks-cutroom-v2-'));
    mediaRoot = join(root, 'media');
    clipPath = join(root, 'clip.mp4');
    await makeClip(clipPath, 21);
    clip = await measureMp4(clipPath, ffprobe);
    fake = await startFakeCutroomV2();
    await seedTwin(recipe);
    await seedTwin(fixtureRecipe);
  });
  afterAll(async () => {
    await fake.close();
    await database.drop();
    await rm(root, { recursive: true, force: true });
  });

  const db = () => database.db;
  const operator = (world = 'ci', handle = db(), publishUnapproved = false) =>
    composeCutroomV2Operator(handle, {
      world,
      publishUnapproved,
      origin: fake.url,
      token: fake.token,
      mediaRoot,
      ffprobePath: ffprobe,
      logEvent,
      // These tests follow a dispatch the moment it is made; the age threshold has its own test (cutroom-v2-order).
      dispatchGraceMs: 0,
    });
  const ledger = () => postgresCutroomV2Ledger(db());

  /** The twin Scroll of the recipe: a factual document v3 with eight documented claims. */
  async function seedTwin(twin: typeof recipe, claims = 8) {
    await db()
      .insertInto('content.assets')
      .values({ id: twin.assetId, revision: 1, kind: 'scroll', status: 'admitted' })
      .execute();
    await db()
      .insertInto('content.asset_revisions')
      .values({
        asset_id: twin.assetId,
        revision: 1,
        provenance_kind: 'generated',
        document_version: 'scroll-document.v3',
        document: JSON.stringify({
          title: '[CI] A twin Scroll',
          dek: 'A promise of ten or more characters.',
          framing: { kind: 'factual' },
        }),
        document_sha256: '0'.repeat(64),
        explanation_unit_id: twin.explanationUnitId,
        language: 'en',
        title: '[CI] A twin Scroll',
        reading_facts: JSON.stringify({}),
      })
      .execute();
    await db()
      .insertInto('content.asset_provenance')
      .values({
        asset_id: twin.assetId,
        revision: 1,
        provenance_version: 'scroll-provenance.v3',
        provenance: JSON.stringify({
          claims: Array.from({ length: claims }, (_, index) => ({
            claimId: `c${index + 1}`,
            statement: `Claim ${index + 1} of the twin.`,
            truthState: 'documented',
          })),
        }),
      })
      .execute();
  }

  const suppliedFacts = Array.from({ length: 8 }, (_, index) => ({
    id: `c${index + 1}`,
    text: `Claim ${index + 1} of the twin.`,
  }));

  /** The result of a job over a clip: six shots that tile the film, each citing one claim and speaking one line. */
  function resultOf(
    jobId: string,
    requestId: string | null,
    over: Partial<FakeResult> = {},
    mp4: FakeMp4 = clip,
  ): FakeResult {
    const film = mp4.duration_s;
    const step = film / 6;
    const edge = (index: number) => Math.round(Math.min(index * step, film) * 1000) / 1000;
    return {
      contract: 'cutroom-v2.reel-result.v1',
      id: jobId,
      request_id: requestId,
      status: 'done',
      approved: true,
      selected_cut: 1,
      template: 'breakdown-explainer',
      voice_model: 'test/voice',
      cost_usd: 0.2345,
      film_s: film,
      mp4,
      title: 'How a twin becomes a film',
      question: 'How?',
      answer: 'A short answer a reader can see under the film.',
      facts: suppliedFacts.map((fact) => ({ ...fact, source: 'supplied' })),
      shots: Array.from({ length: 6 }, (_, index) => ({
        n: index + 1,
        start_s: edge(index),
        end_s: index === 5 ? film : edge(index + 1),
        facts: [`c${index + 1}`],
        lines: [
          {
            who: 'narrator',
            text: `Line ${index + 1}.`,
            start_s: edge(index) + 0.1,
            end_s: (index === 5 ? film : edge(index + 1)) - 0.1,
          },
        ],
      })),
      credits:
        '# Credits\n\n- Music: "Test tune" by Someone, Licensed under Creative Commons: By Attribution 4.0 (put this line in the post description)\n- Voice: synthetic (test/voice): tick the AI-label toggle\n',
      review: { summary: 'Fine.', scores: { hook: 4 } },
      blocking_fails: [],
      ...over,
    };
  }

  /** One sent request is in flight at a time (migration 0131): close whatever an earlier test left running. */
  async function settleEarlier() {
    for (let open = await ledger().inFlight(); open !== undefined; open = await ledger().inFlight()) {
      if (open.state === 'dispatched') await ledger().advance(open.id, { kind: 'unknown', code: 'test_cleanup' });
      if (open.state === 'dispatched' || open.state === 'unknown')
        await ledger().advance(open.id, { kind: 'written_off', reason: 'test cleanup' });
      else await ledger().finish(open.id, { status: 'failed', code: 'cost_not_reported' });
    }
  }

  /** What `order` will leave (a later slice): an order, an attempt that was dispatched and accepted, and the job running at the fake. */
  async function sentAttempt(options: { facts?: typeof suppliedFacts; research?: boolean } = {}) {
    await settleEarlier();
    const order = await ledger().ensureOrder({
      recipeKey: RECIPE_KEY,
      twin: { assetId: recipe.assetId, revision: 1 },
      // A research order's unit is named for the order by the ledger, whatever is given here (D-465).
      explanationUnitId: recipe.explanationUnitId,
      topicId: recipe.topicId,
      research: options.research ?? false,
      facts: options.research ? [] : (options.facts ?? suppliedFacts),
      requestText: '[CI] A twin Scroll. A promise of ten or more characters.',
      fixture: false,
    });
    const requestId = `ks-ci-${randomBytes(16).toString('hex')}`;
    const reserved = (await ledger().reserve({
      orderId: order.id,
      requestId,
      requestUtf8: JSON.stringify({ request: order.requestText }),
    }))!;
    await ledger().advance(reserved.id, { kind: 'dispatching' });
    const jobId = `job-${randomBytes(4).toString('hex')}`;
    fake.addJob({ id: jobId, requestId, status: 'running', stage: 'shots', mp4Path: clipPath });
    await ledger().advance(reserved.id, { kind: 'accepted', jobId });
    return { attemptId: reserved.id, jobId, requestId, order };
  }

  const reelsOf = () =>
    db().selectFrom('content.assets').select(['id', 'revision']).where('kind', '=', 'reel').execute();
  const mediaFiles = async () =>
    existsSync(join(mediaRoot, 'sha256'))
      ? (await readdir(join(mediaRoot, 'sha256'), { recursive: true })).filter((name) => name.endsWith('.mp4'))
      : [];
  const attempt = async (id: string) =>
    (await sql<Record<string, unknown>>`select * from content.cutroom_v2_attempts where id = ${id}::uuid`.execute(db()))
      .rows[0]!;

  describe('an approved cut', () => {
    it('is copied, checked and published as a Reel with its provenance, credits and coverage, and its cost is recorded once', async () => {
      const sent = await sentAttempt();
      expect(await operator().follow({ attemptId: sent.attemptId })).toMatchObject({
        kind: 'running',
        attempt: { state: 'accepted' },
      });
      expect(await reelsOf()).toHaveLength(0);
      fake.finish(sent.jobId, { result: resultOf(sent.jobId, sent.requestId) });

      const followed = await operator().follow({ attemptId: sent.attemptId });
      expect(followed).toMatchObject({ kind: 'published', revision: 1, created: true, coverage: 'admitted' });
      if (followed.kind !== 'published') return;

      const stored = await attempt(sent.attemptId);
      expect(stored).toMatchObject({
        state: 'accepted',
        job_status: 'done',
        approved: true,
        selected_cut: 1,
        cost_usd: '0.2345',
        asset_id: followed.assetId,
        coverage_code: 'admitted',
        publish_code: null,
        fixture: false,
      });
      expect(stored['result_sha256']).toMatch(/^[0-9a-f]{64}$/);
      expect(events.filter((entry) => entry.event === 'content.cutroom_v2_job_finished')).toHaveLength(1);
      expect(events.find((entry) => entry.event === 'content.cutroom_v2_job_finished')?.fields).toMatchObject({
        outcome: 'done_approved',
        costMicros: 234_500,
      });

      const revision = await db()
        .selectFrom('content.asset_revisions')
        .selectAll()
        .where('asset_id', '=', followed.assetId)
        .executeTakeFirstOrThrow();
      expect(revision).toMatchObject({
        revision: 1,
        provenance_kind: 'cutroom_import',
        explanation_unit_id: recipe.explanationUnitId,
        title: 'How a twin becomes a film',
      });
      const document = revision.document as {
        summary: string;
        fixture: boolean;
        truthLabel: string;
        captions: string;
        mediaKey: string;
        durationMs: number;
      };
      expect(document).toMatchObject({ fixture: false, truthLabel: 'generated', captions: 'burned_in' });
      // The licence line is shown (D-472); the posting checklist's own instructions and the voice line are not.
      expect(document.summary).toBe(
        'A short answer a reader can see under the film.\n\nCredits: Music: "Test tune" by Someone, Licensed under Creative Commons: By Attribution 4.0',
      );
      const provenance = await db()
        .selectFrom('content.asset_provenance')
        .select(['provenance_version', 'provenance'])
        .where('asset_id', '=', followed.assetId)
        .executeTakeFirstOrThrow();
      expect(provenance.provenance_version).toBe('reel-provenance.v2');
      expect(provenance.provenance).toMatchObject({
        engine: 'cutroom-v2',
        jobId: sent.jobId,
        requestId: sent.requestId,
        attemptId: sent.attemptId,
        recipe: RECIPE_KEY,
        research: false,
        fixture: false,
        witness: 'engine-attested, not independent',
        mediaSha256: clip.sha256,
        twin: { assetId: recipe.assetId, assetRevision: 1, explanationUnitId: recipe.explanationUnitId },
      });
      const imports = await sql<{
        run_id: string;
        script_name: string;
        fixture: boolean;
      }>`select run_id, script_name, fixture from content.reel_imports where asset_id = ${followed.assetId}::uuid`.execute(
        db(),
      );
      expect(imports.rows).toEqual([{ run_id: sent.attemptId, script_name: 'cutroom-v2', fixture: false }]);
      expect(await mediaFiles()).toHaveLength(1);
      // The Reel is in its twin's planet and unit, and its coverage is decided from the shots.
      expect(
        (
          await sql`select 1 from content.encounter_topics where asset_id = ${followed.assetId}::uuid and topic_id = ${recipe.topicId}`.execute(
            db(),
          )
        ).rows,
      ).toHaveLength(1);
      expect(
        (await sql`select 1 from content.coverage_heads where asset_id = ${followed.assetId}::uuid`.execute(db())).rows,
      ).toHaveLength(1);
    });

    it('makes no second Reel when the same result is followed, imported or published again', async () => {
      const [first] = await reelsOf();
      const row = (
        await sql<{
          id: string;
        }>`select id from content.cutroom_v2_attempts where asset_id = ${first!.id}::uuid`.execute(db())
      ).rows[0]!;
      const before = (await sql<{ n: string }>`select count(*)::text n from content.asset_revisions`.execute(db()))
        .rows[0]!.n;
      expect(await operator().follow({ attemptId: row.id })).toMatchObject({
        kind: 'published',
        revision: 1,
        created: false,
      });
      expect(await operator().import({ attemptId: row.id })).toMatchObject({ kind: 'imported', copied: false });
      expect(await operator().publish({ attemptId: row.id })).toMatchObject({
        kind: 'published',
        revision: 1,
        created: false,
      });
      expect(
        (await sql<{ n: string }>`select count(*)::text n from content.asset_revisions`.execute(db())).rows[0]!.n,
      ).toBe(before);
      expect(await reelsOf()).toHaveLength(1);
      expect(fake.calls.filter((call) => call.endsWith('/reel.mp4'))).toHaveLength(1);
    });

    it('becomes revision 2 of the unit’s Reel when a second job is approved for it, and the media grant plays that revision', async () => {
      const sent = await sentAttempt();
      expect(sent.order.id).toBe(
        (
          await sql<{
            order_id: string;
          }>`select order_id from content.cutroom_v2_attempts where asset_id is not null`.execute(db())
        ).rows[0]!.order_id,
      );
      const other = join(root, 'second.mp4');
      await makeClip(other, 24);
      const second = await measureMp4(other, ffprobe);
      fake.addJob({ id: sent.jobId, requestId: sent.requestId, mp4Path: other });
      fake.finish(sent.jobId, {
        result: resultOf(sent.jobId, sent.requestId, { title: 'A second, better cut' }, second),
      });
      const followed = await operator().follow({ attemptId: sent.attemptId });
      expect(followed).toMatchObject({ kind: 'published', revision: 2, created: true });
      if (followed.kind !== 'published') return;
      const reels = await reelsOf();
      expect(reels).toEqual([{ id: followed.assetId, revision: 2 }]);
      expect(
        (
          await sql<{
            revision: number;
          }>`select revision from content.asset_revisions where asset_id = ${followed.assetId}::uuid order by revision`.execute(
            db(),
          )
        ).rows.map((row) => row.revision),
      ).toEqual([1, 2]);
      expect((await attempt(sent.attemptId))['asset_revision']).toBe(2);
      expect(
        (await sql`select 1 from content.reel_imports where asset_id = ${followed.assetId}::uuid`.execute(db())).rows,
      ).toHaveLength(2);

      // A reader opens the Reel and is granted the file of revision 2: its bytes are the ones cutroom-v2 served.
      const person = await seedPerson(db());
      const cases = await scrollUseCases(database);
      try {
        const opened = await cases.openExposure(person.authority, {
          commandId: randomUUID(),
          target: { kind: 'reel', assetId: followed.assetId },
          origin: { kind: 'direct' },
          capabilities: textCapabilities,
        });
        expect(opened.kind).toBe('opened');
        if (opened.kind !== 'opened') return;
        const granted = await makeMediaAccess(db())(person.authority, opened.outcome.exposureId);
        expect(granted).toMatchObject({
          sha256: second.sha256,
          size: second.bytes,
          document: { revision: 2, title: 'A second, better cut' },
        });
      } finally {
        await cases.close();
      }
    });
  });

  describe('a result or a file that does not pass', () => {
    /** Follows a job whose result is `over` the good one and says what became of it. */
    async function refused(over: Partial<FakeResult>, options: { fixtureMp4?: FakeMp4; clipFile?: string } = {}) {
      const sent = await sentAttempt();
      if (options.clipFile !== undefined)
        fake.addJob({ id: sent.jobId, requestId: sent.requestId, mp4Path: options.clipFile });
      const before = await reelsOf();
      const files = await mediaFiles();
      const downloads = fake.calls.filter((call) => call.endsWith('/reel.mp4')).length;
      fake.finish(sent.jobId, { result: resultOf(sent.jobId, sent.requestId, over, options.fixtureMp4) });
      const result = await operator().follow({ attemptId: sent.attemptId });
      const again = await operator().follow({ attemptId: sent.attemptId });
      expect(await reelsOf()).toEqual(before);
      expect(await mediaFiles()).toEqual(files);
      return {
        result,
        again,
        sent,
        downloaded: fake.calls.filter((call) => call.endsWith('/reel.mp4')).length - downloads,
      };
    }

    it('refuses a file whose hash is not the one the result names, and copies nothing', async () => {
      const { result, again, sent } = await refused(
        {},
        { fixtureMp4: { ...clip, sha256: 'f'.repeat(64) }, clipFile: clipPath },
      );
      expect(result).toMatchObject({ kind: 'closed', code: 'checksum_mismatch' });
      expect(again).toMatchObject({ kind: 'closed', code: 'checksum_mismatch' });
      expect(await attempt(sent.attemptId)).toMatchObject({
        publish_code: 'checksum_mismatch',
        media_id: null,
        asset_id: null,
      });
    });

    it('refuses a file whose size is not the one the result names', async () => {
      const { result } = await refused({}, { fixtureMp4: { ...clip, bytes: clip.bytes + 1 }, clipFile: clipPath });
      expect(result).toMatchObject({ kind: 'closed', code: 'checksum_mismatch' });
    });

    it('refuses shots that do not tile the film', async () => {
      const good = resultOf('x', 'x');
      const gap = good.shots.map((shot, index) => (index === 3 ? { ...shot, start_s: shot.start_s + 1 } : shot));
      const { result, downloaded } = await refused({ shots: gap });
      expect(result).toMatchObject({ kind: 'closed', code: 'shots_gap' });
      // Nothing is copied for a result that does not pass.
      expect(downloaded).toBe(0);
      const short = good.shots.slice(0, 5);
      expect((await refused({ shots: short })).result).toMatchObject({ kind: 'closed', code: 'shots_end' });
    });

    it('refuses a shot without lines, and a shot that cites a fact the result does not hold', async () => {
      const good = resultOf('x', 'x');
      expect(
        (await refused({ shots: good.shots.map((shot, index) => (index === 2 ? { ...shot, lines: [] } : shot)) }))
          .result,
      ).toMatchObject({ kind: 'closed', code: 'shot_without_lines' });
      expect(
        (await refused({ shots: good.shots.map((shot, index) => (index === 1 ? { ...shot, facts: ['nope'] } : shot)) }))
          .result,
      ).toMatchObject({ kind: 'closed', code: 'shot_fact_unknown' });
    });

    it('refuses a fact sheet that is not the one that was sent', async () => {
      // A subset of the sent facts is normal (#930); a sent fact with other words is not.
      const { result } = await refused({
        facts: suppliedFacts.map((fact, i) => ({
          ...fact,
          text: i === 0 ? `${fact.text} (reworded)` : fact.text,
          source: 'supplied',
        })),
      });
      expect(result).toMatchObject({ kind: 'closed', code: 'fact_sheet_mismatch' });
    });

    it('refuses a cut the engine did not approve (D-466), and copies nothing', async () => {
      const { result, downloaded, sent } = await refused({ approved: false });
      expect(result).toMatchObject({ kind: 'closed', code: 'result_not_approved' });
      expect(downloaded).toBe(0);
      // The verdict and the cost are still recorded: the job ended and cost what it cost.
      expect(await attempt(sent.attemptId)).toMatchObject({ job_status: 'done', approved: false, cost_usd: '0.2345' });
      expect((await refused({ blocking_fails: ['same_view'] })).result).toMatchObject({
        kind: 'closed',
        code: 'result_blocking_fails',
      });
    });

    it('refuses a result for another job or another request', async () => {
      expect((await refused({ request_id: 'ks-ci-other' })).result).toMatchObject({
        kind: 'closed',
        code: 'result_request_mismatch',
      });
      expect((await refused({ id: 'some-other-job' })).result).toMatchObject({
        kind: 'closed',
        code: 'result_job_mismatch',
      });
    });

    it('refuses a film over 120 seconds (D-486) and a file over 64 MiB before copying either', async () => {
      const long = join(root, 'long.mp4');
      await makeClip(long, 121);
      const longMp4 = await measureMp4(long, ffprobe);
      const over = await refused({}, { fixtureMp4: longMp4, clipFile: long });
      expect(over.result).toMatchObject({ kind: 'closed', code: 'media_profile_refused' });
      expect(over.downloaded).toBe(0);
      const big = await refused({}, { fixtureMp4: { ...clip, bytes: 65 * MIB }, clipFile: clipPath });
      expect(big.result).toMatchObject({ kind: 'closed', code: 'media_size' });
      expect(big.downloaded).toBe(0);
    });

    it('refuses a file that is longer than the result says, after copying it', async () => {
      const long = join(root, 'long-2.mp4');
      await makeClip(long, 121);
      // The result claims a 21 s film for a 121 s file: the profile check finds it once the file is in the store's staging area.
      const claimed = {
        ...clip,
        sha256: (await measureMp4(long, ffprobe)).sha256,
        bytes: (await measureMp4(long, ffprobe)).bytes,
      };
      const { result, downloaded } = await refused({}, { fixtureMp4: claimed, clipFile: long });
      expect(result).toMatchObject({ kind: 'closed', code: 'media_profile_refused' });
      expect(downloaded).toBe(1);
    });

    it('holds a cut whose Scroll changed, and publishes it when the Scroll is as it was', async () => {
      const sent = await sentAttempt({ facts: suppliedFacts });
      fake.finish(sent.jobId, { result: resultOf(sent.jobId, sent.requestId) });
      await sql`update content.assets set revision = 2 where id = ${recipe.assetId}::uuid`.execute(db());
      const held = await operator().follow({ attemptId: sent.attemptId });
      expect(held).toMatchObject({ kind: 'held', code: 'twin_changed' });
      expect(await attempt(sent.attemptId)).toMatchObject({ publish_code: 'twin_changed', asset_id: null });
      // Imported once, and not copied again on the next try.
      const downloads = fake.calls.filter((call) => call.endsWith('/reel.mp4')).length;
      await sql`update content.assets set revision = 1 where id = ${recipe.assetId}::uuid`.execute(db());
      expect(await operator().follow({ attemptId: sent.attemptId })).toMatchObject({ kind: 'published' });
      expect(fake.calls.filter((call) => call.endsWith('/reel.mp4')).length).toBe(downloads);
    });

    it('keeps a large result, and closes one whose stored form is too large for the ledger or the provenance, instead of failing on every try', async () => {
      // About 250 KB as it came; Postgres writes it out longer (a space after each colon and comma).
      const near = Object.fromEntries(Array.from({ length: 21_000 }, (_, index) => [`k${index}`, 1]));
      const sent = await sentAttempt();
      fake.finish(sent.jobId, {
        result: resultOf(sent.jobId, sent.requestId, { review: { summary: 'ok', scores: near } }),
      });
      // The ledger keeps it (its limit has room for the longer jsonb text); the provenance row does not, so the cut is refused for
      // good, with a code, on every try, and nothing is half written.
      const before = (await sql<{ n: string }>`select count(*)::text n from content.asset_revisions`.execute(db()))
        .rows[0]!.n;
      for (let tries = 0; tries < 2; tries += 1)
        expect(await operator().follow({ attemptId: sent.attemptId })).toMatchObject({
          kind: 'closed',
          code: 'result_too_large',
        });
      expect(await attempt(sent.attemptId)).toMatchObject({ publish_code: 'result_too_large', asset_id: null });
      expect(
        (await sql<{ n: string }>`select count(*)::text n from content.asset_revisions`.execute(db())).rows[0]!.n,
      ).toBe(before);
      const size = (
        await sql<{
          n: number;
        }>`select octet_length(result_json::text) n from content.cutroom_v2_attempts where id = ${sent.attemptId}::uuid`.execute(
          db(),
        )
      ).rows[0]!.n;
      expect(size).toBeGreaterThan(262_144);

      // A large result that fits is published.
      const fits = Object.fromEntries(Array.from({ length: 9000 }, (_, index) => [`k${index}`, 1]));
      const third = await sentAttempt();
      fake.finish(third.jobId, {
        result: resultOf(third.jobId, third.requestId, { review: { summary: 'ok', scores: fits } }),
      });
      expect(await operator().follow({ attemptId: third.attemptId })).toMatchObject({ kind: 'published' });

      // 4000 numbers of 1e300 are 48 KB as they came and over 1 MiB once written out.
      const wide = Object.fromEntries(Array.from({ length: 4000 }, (_, index) => [`k${index}`, 1e300]));
      const other = await sentAttempt();
      fake.finish(other.jobId, {
        result: resultOf(other.jobId, other.requestId, { review: { summary: 'ok', scores: wide } }),
      });
      for (let tries = 0; tries < 2; tries += 1)
        expect(await operator().follow({ attemptId: other.attemptId })).toMatchObject({
          kind: 'closed',
          code: 'result_too_large',
        });
      expect(await attempt(other.attemptId)).toMatchObject({
        job_status: 'done',
        result_json: null,
        outcome_code: 'result_too_large',
      });
    });

    it('closes a job that failed with no result and no cost, and says so', async () => {
      const sent = await sentAttempt();
      fake.finish(sent.jobId, { failed: true });
      expect(await operator().follow({ attemptId: sent.attemptId })).toMatchObject({
        kind: 'closed',
        code: 'cost_not_reported',
      });
      expect(await attempt(sent.attemptId)).toMatchObject({
        job_status: 'failed',
        cost_usd: null,
        result_json: null,
        outcome_code: 'cost_not_reported',
      });
    });
  });

  describe('a cut the engine did not approve, in a world that publishes it (D-517)', () => {
    const verdict = { approved: false, blocking_fails: ['same_view'] };

    it('is refused with the switch off and published with it on, whose provenance and ledger keep the true verdict', async () => {
      const off = await sentAttempt();
      fake.finish(off.jobId, { result: resultOf(off.jobId, off.requestId, verdict) });
      const before = await reelsOf();
      expect(await operator().follow({ attemptId: off.attemptId })).toMatchObject({
        kind: 'closed',
        code: 'result_not_approved',
      });
      expect(await reelsOf()).toEqual(before);

      const on = await sentAttempt();
      fake.finish(on.jobId, { result: resultOf(on.jobId, on.requestId, verdict) });
      const followed = await operator('ci', db(), true).follow({ attemptId: on.attemptId });
      expect(followed).toMatchObject({ kind: 'published', coverage: 'admitted' });
      if (followed.kind !== 'published') return;
      expect(await attempt(on.attemptId)).toMatchObject({
        job_status: 'done',
        approved: false,
        asset_id: followed.assetId,
        publish_code: null,
      });
      const provenance = await db()
        .selectFrom('content.asset_provenance')
        .select('provenance')
        .where('asset_id', '=', followed.assetId)
        .where('revision', '=', followed.revision)
        .executeTakeFirstOrThrow();
      expect(provenance.provenance).toMatchObject({ result: { approved: false }, jobId: on.jobId, fixture: false });
      // The same attempt is not published twice, and the import and publish commands agree with follow.
      expect(await operator('ci', db(), true).publish({ attemptId: on.attemptId })).toMatchObject({
        kind: 'published',
        created: false,
      });
    });

    it('keeps every other check: a result whose shots do not tile, or that answers another request, is refused with the switch on', async () => {
      const bad = await sentAttempt();
      fake.finish(bad.jobId, {
        result: resultOf(bad.jobId, bad.requestId, {
          ...verdict,
          shots: resultOf(bad.jobId, bad.requestId).shots.slice(0, 5),
        }),
      });
      const before = await reelsOf();
      expect(await operator('ci', db(), true).follow({ attemptId: bad.attemptId })).toMatchObject({
        kind: 'closed',
        code: 'shots_end',
      });
      const other = await sentAttempt();
      fake.finish(other.jobId, { result: resultOf(other.jobId, 'ks-ci-other', verdict) });
      expect(await operator('ci', db(), true).follow({ attemptId: other.attemptId })).toMatchObject({
        kind: 'closed',
        code: 'result_request_mismatch',
      });
      expect(await reelsOf()).toEqual(before);
    });
  });

  describe('a request that may have been sent', () => {
    async function dispatched() {
      await settleEarlier();
      const order = await ledger().ensureOrder({
        recipeKey: RECIPE_KEY,
        twin: { assetId: recipe.assetId, revision: 1 },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts: suppliedFacts,
        requestText: 'x',
        fixture: false,
      });
      const requestId = `ks-ci-${randomBytes(16).toString('hex')}`;
      const reserved = (await ledger().reserve({ orderId: order.id, requestId, requestUtf8: '{}' }))!;
      await ledger().advance(reserved.id, { kind: 'dispatching' });
      return { attemptId: reserved.id, requestId };
    }

    it('is looked up by its request id: not found stays unknown and is never resent, found is accepted', async () => {
      const { attemptId, requestId } = await dispatched();
      const posts = fake.calls.filter((call) => call.startsWith('POST')).length;
      expect(await operator().follow({ attemptId })).toMatchObject({
        kind: 'unknown',
        code: 'unknown_not_found',
        attempt: { state: 'unknown' },
      });
      expect(await operator().follow({ attemptId })).toMatchObject({ kind: 'unknown', code: 'unknown_not_found' });
      expect(fake.calls.filter((call) => call.startsWith('POST')).length).toBe(posts);
      fake.addJob({ id: `late-${requestId.slice(-6)}`, requestId, status: 'running' });
      expect(await operator().follow({ attemptId })).toMatchObject({
        kind: 'running',
        attempt: { state: 'accepted', jobId: `late-${requestId.slice(-6)}` },
      });
    });

    it('can be written off with a reason once it is unknown, and then follows nothing', async () => {
      const { attemptId } = await dispatched();
      expect(await operator().writeOff({ attemptId, reason: 'cli:test: no job' })).toMatchObject({
        kind: 'refused',
        code: 'not_unknown',
      });
      await operator().follow({ attemptId });
      expect(await operator().writeOff({ attemptId, reason: ' ' })).toMatchObject({
        kind: 'refused',
        code: 'reason_missing',
      });
      expect(await operator().writeOff({ attemptId, reason: 'cli:test: no job' })).toMatchObject({
        kind: 'written_off',
      });
      expect(await attempt(attemptId)).toMatchObject({ state: 'written_off', operator_note: 'cli:test: no job' });
      expect(await operator().follow({ attemptId })).toMatchObject({ kind: 'idle' });
    });

    it('is not reachable when cutroom-v2 refuses the token, and nothing is decided', async () => {
      const { attemptId } = await dispatched();
      const wrong = composeCutroomV2Operator(db(), {
        world: 'ci',
        origin: fake.url,
        token: 'wrong-token-wrong-token-wrong-token',
        mediaRoot,
        ffprobePath: ffprobe,
        dispatchGraceMs: 0,
      });
      expect(await wrong.follow({ attemptId })).toMatchObject({ kind: 'held', code: 'engine_unreachable' });
      expect(await attempt(attemptId)).toMatchObject({ state: 'dispatched' });
    });
  });

  describe('the ledger', () => {
    it('never deletes, never moves back, and keeps what is set', async () => {
      const sent = await sentAttempt();
      await expect(
        sql`delete from content.cutroom_v2_attempts where id = ${sent.attemptId}::uuid`.execute(db()),
      ).rejects.toThrow(/never_deleted/);
      await expect(
        sql`update content.cutroom_v2_attempts set state = 'reserved' where id = ${sent.attemptId}::uuid`.execute(db()),
      ).rejects.toThrow(/immutable/);
      await expect(
        sql`update content.cutroom_v2_attempts set job_id = 'other' where id = ${sent.attemptId}::uuid`.execute(db()),
      ).rejects.toThrow(/immutable/);
      await expect(sql`delete from content.cutroom_v2_orders`.execute(db())).rejects.toThrow(/immutable/);
    });

    it('reports every order, attempt and cost, and the total, without request bytes or result text', async () => {
      const status = await operator().status();
      expect(status.rows.length).toBeGreaterThan(5);
      expect(status.totalCostUsd).toBeGreaterThan(0.4);
      expect(JSON.stringify(status)).not.toContain('A short answer');
      expect(JSON.stringify(status)).not.toContain('request_utf8');
    });
  });

  describe('a test cut (D-467)', () => {
    const testJob = (id: string, over: Partial<FakeResult> = {}) => {
      fake.addJob({
        id,
        status: 'done',
        stage: 'done',
        mp4Path: clipPath,
        result: resultOf(id, null, { approved: false, ...over }),
      });
    };

    it('is adopted only in ci or local, and only into a database named for tests', async () => {
      testJob('old-run--cut1');
      expect(await operator('dev').adoptTest({ jobId: 'old-run--cut1' })).toMatchObject({
        kind: 'refused',
        code: 'world',
      });
      expect(await operator('stage').adoptTest({ jobId: 'old-run--cut1' })).toMatchObject({
        kind: 'refused',
        code: 'world',
      });
      // A database that is not named ks_it_* or knowscroll_fixture_*: refused by the command, and by the database itself.
      const name = `other_${randomBytes(4).toString('hex')}`;
      await withAdmin((admin) =>
        admin.query(`create database ${quoteIdentifier(name)} template ${quoteIdentifier(inject('templateDatabase'))}`),
      );
      const other = createDatabase<Database>(
        { url: databaseUrl(name), applicationName: 'cutroom-v2-other', poolMax: 2, statementTimeoutMs: 20_000 },
        { onIdleClientError: () => undefined },
      );
      try {
        expect(await operator('ci', other.db).adoptTest({ jobId: 'old-run--cut1' })).toMatchObject({
          kind: 'refused',
          code: 'fixture_database',
        });
        await expect(
          sql`insert into content.cutroom_v2_orders (id, recipe_key, explanation_unit_id, topic_id, research, facts_json, request_text, fixture)
            values (${randomUUID()}::uuid, 'test-cut', 'u', 't', false, '[]'::jsonb, 'x', true)`.execute(other.db),
        ).rejects.toThrow(/fixture_reel_database_refused/);
      } finally {
        await other.close();
        await withAdmin((admin) => admin.query(`drop database if exists ${quoteIdentifier(name)} with (force)`));
      }
    });

    it('with a recipe joins that Scroll’s unit as a labelled fixture, whatever the engine said, with no coverage and no request id', async () => {
      testJob('old-run--cut2');
      const adopted = await operator().adoptTest({ jobId: 'old-run--cut2', recipeKey: FIXTURE_RECIPE_KEY });
      expect(adopted).toMatchObject({ kind: 'adopted' });
      if (adopted.kind !== 'adopted') return;
      expect(await operator().adoptTest({ jobId: 'old-run--cut2', recipeKey: FIXTURE_RECIPE_KEY })).toMatchObject({
        kind: 'unchanged',
        attemptId: adopted.attemptId,
      });
      const followed = await operator().follow({ attemptId: adopted.attemptId });
      expect(followed).toMatchObject({ kind: 'published', coverage: 'fixture' });
      if (followed.kind !== 'published') return;
      const revision = await db()
        .selectFrom('content.asset_revisions')
        .selectAll()
        .where('asset_id', '=', followed.assetId)
        .where('revision', '=', followed.revision)
        .executeTakeFirstOrThrow();
      expect(revision.title).toBe('[Test cut] How a twin becomes a film');
      expect(revision.document).toMatchObject({ fixture: true });
      const provenance = (
        await db()
          .selectFrom('content.asset_provenance')
          .select('provenance')
          .where('asset_id', '=', followed.assetId)
          .where('revision', '=', followed.revision)
          .executeTakeFirstOrThrow()
      ).provenance;
      expect(provenance).toMatchObject({
        fixture: true,
        testMaterial: { source: 'cutroom-v2 var/runs', run: 'old-run--cut2' },
        result: { approved: false },
      });
      expect(
        (
          await sql`select 1 from content.coverage_heads where asset_id = ${followed.assetId}::uuid and asset_revision = ${followed.revision}`.execute(
            db(),
          )
        ).rows,
      ).toHaveLength(0);
      expect(
        (await sql`select fixture from content.reel_imports where run_id = ${adopted.attemptId}::uuid`.execute(db()))
          .rows,
      ).toEqual([{ fixture: true }]);
      expect(await attempt(adopted.attemptId)).toMatchObject({
        origin: 'adopted',
        approved: false,
        fixture: true,
        coverage_code: 'fixture',
      });
    });

    it('without a recipe has a unit of its own and no topic', async () => {
      testJob('old-run--cut3');
      const adopted = await operator().adoptTest({ jobId: 'old-run--cut3' });
      if (adopted.kind !== 'adopted') throw new Error('not adopted');
      const followed = await operator().follow({ attemptId: adopted.attemptId });
      if (followed.kind !== 'published') throw new Error(`not published: ${JSON.stringify(followed)}`);
      expect(followed.revision).toBe(1);
      const unit = (
        await db()
          .selectFrom('content.asset_revisions')
          .select('explanation_unit_id')
          .where('asset_id', '=', followed.assetId)
          .executeTakeFirstOrThrow()
      ).explanation_unit_id;
      expect(unit).toBe('test-cut-old-run--cut3');
      expect(
        (await sql`select 1 from content.encounter_topics where asset_id = ${followed.assetId}::uuid`.execute(db()))
          .rows,
      ).toHaveLength(0);
    });

    it('still holds the cut to the structure checks: a result whose shots do not tile is refused', async () => {
      const good = resultOf('x', null);
      testJob('old-run--cut4', {
        shots: good.shots.map((shot, index) => (index === 1 ? { ...shot, lines: [] } : shot)),
      });
      const adopted = await operator().adoptTest({ jobId: 'old-run--cut4' });
      if (adopted.kind !== 'adopted') throw new Error('not adopted');
      expect(await operator().follow({ attemptId: adopted.attemptId })).toMatchObject({
        kind: 'closed',
        code: 'shot_without_lines',
      });
    });
  });

  describe('a research cut (D-465)', () => {
    it('is published in a unit of its own under the twin’s planet, with no coverage', async () => {
      const sent = await sentAttempt({ research: true });
      fake.finish(sent.jobId, {
        result: resultOf(sent.jobId, sent.requestId, {
          facts: suppliedFacts.map((fact) => ({ ...fact, source: 'reference' })),
        }),
      });
      const followed = await operator().follow({ attemptId: sent.attemptId });
      expect(followed).toMatchObject({ kind: 'published', revision: 1, coverage: 'research_reel' });
      if (followed.kind !== 'published') return;
      const unit = (
        await db()
          .selectFrom('content.asset_revisions')
          .select('explanation_unit_id')
          .where('asset_id', '=', followed.assetId)
          .executeTakeFirstOrThrow()
      ).explanation_unit_id;
      expect(unit).toBe(`cutroom-v2-research-${sent.order.id}`);
      expect(unit).not.toBe(recipe.explanationUnitId);
      // The table holds to it: a research order in another unit is refused.
      await expect(
        sql`insert into content.cutroom_v2_orders (id, recipe_key, twin_asset_id, twin_revision, explanation_unit_id, topic_id, research, facts_json, request_text)
          values (${randomUUID()}::uuid, 'x', ${recipe.assetId}::uuid, 2, 'some-unit', 't', true, '[]'::jsonb, 'x')`.execute(
          db(),
        ),
      ).rejects.toThrow(/cutroom_v2_orders/);
      expect(
        (await sql`select 1 from content.coverage_heads where asset_id = ${followed.assetId}::uuid`.execute(db())).rows,
      ).toHaveLength(0);
    });
  });
});
