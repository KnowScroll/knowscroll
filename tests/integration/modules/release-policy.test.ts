import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { produceScrollJob } from '@knowscroll/backend/modules/content';
import { makeReleasePolicy, makeReviewGate } from '@knowscroll/backend/modules/content/nest-providers';
import { releasePolicyStore } from '../../../packages/backend/src/modules/content/adapters/release-policy-store.js';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { RELEASE_POLICY } from '../../../packages/backend/src/modules/content/domain/release-policy.js';
import { FACT_CHECK_VERSION } from '../../../packages/backend/src/modules/content/production/story/index.js';
import { catalogueOf } from '../support/catalogue.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { enableProductionScope } from '../support/generated-scroll.js';
import { storeOldRow } from '../support/stored-old-row.js';
import { fixtureStoryWorker } from '../support/story-worker.js';

const person = 'cli:ci-reviewer';
const on = { enabled: true, dailyCap: 5 } as const;

interface Held {
  readonly assetId: string;
  readonly revision: number;
}

/**
 * The release policy of held library Scrolls (#674, D-418) against a real PostgreSQL 16 database. The Scrolls are made by the production job over
 * a labelled CI fixture model, so the fact check the policy asks for is the one the making itself recorded. This proves what the policy reads,
 * releases, holds and refuses, never what a model says about a Scroll.
 */

describe('the release policy of held library Scrolls (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let worker: ReturnType<typeof fixtureStoryWorker>;
  const gate = () => makeReviewGate(database.db);
  const policy = () => makeReleasePolicy(database.db, catalogueOf(database.db));

  beforeAll(async () => {
    database = await createTestDatabase<Database>('release_policy');
    await enableProductionScope(database.db);
    worker = fixtureStoryWorker(database);
  });
  afterAll(async () => {
    await database.drop();
  });

  /** The recipe's next take, made by the job and held for review, with its coverage and the check of its facts. */
  async function ready(key: RecipeKey): Promise<Held> {
    const { rows } = await sql<{ take: number }>`select coalesce(max(take), 0) + 1 as take
      from content.scroll_production_runs where topic = ${key}`.execute(database.db);
    const made = await worker.run(produceScrollJob(key, rows[0]!.take), { signal: signal() });
    if (made.kind !== 'finished' || made.result.outcome !== 'published') throw new Error('CI expected a story');
    const held = { assetId: RECIPES[key].assetId, revision: made.result.revision! };
    await withoutBankAndWar(held);
    return held;
  }

  /** The CI story is about a bank and names a war, which are words of a sensitive category. Here it says neither. */
  const withoutBankAndWar = async ({ assetId, revision }: Held) => {
    const { document } = await database.db
      .selectFrom('content.asset_revisions')
      .select('document')
      .where('asset_id', '=', assetId)
      .where('revision', '=', revision)
      .executeTakeFirstOrThrow();
    const plain = JSON.stringify(document)
      .replaceAll('vault-open', 'working')
      .replace(/\bbank\b/giu, (word) => (word === 'bank' ? 'mill' : 'Mill'))
      .replaceAll('civil war', 'a blockade');
    await sql`update content.asset_revisions set document = ${plain}::jsonb
      where asset_id = ${assetId}::uuid and revision = ${revision}::integer`.execute(database.db);
  };

  /** Keeps a Scroll out of every later count: the test is done with it. */
  const discard = async (held: Held) =>
    expect(await gate().reject({ ...held, reason: 'CI fixture', decidedBy: person })).toMatchObject({
      kind: 'rejected',
    });

  const reviewOf = (held: Held) =>
    database.db
      .selectFrom('content.revision_reviews')
      .selectAll()
      .where('asset_id', '=', held.assetId)
      .where('revision', '=', held.revision)
      .executeTakeFirstOrThrow();
  const assetOf = (held: Held) =>
    database.db
      .selectFrom('content.assets')
      .select(['status', 'revision'])
      .where('id', '=', held.assetId)
      .executeTakeFirstOrThrow();
  const holds = async () => (await policy().status(on)).held;
  const setTopic = (held: Held, topicId: string) =>
    sql`update content.encounter_topics set topic_id = ${topicId}
      where asset_id = ${held.assetId}::uuid and asset_revision = ${held.revision}::integer and role = 'primary'`.execute(
      database.db,
    );
  const approvalsOf = (topicId: string) =>
    sql<{
      approved_by: string;
      revoked_by: string | null;
      revoked_for: string | null;
    }>`select approved_by, revoked_by, revoked_for from content.release_topic_approvals where topic_id = ${topicId} order by approved_at, id`
      .execute(database.db)
      .then((result) => result.rows);
  /** Approves a topic without the command, which refuses a sensitive one: the sweep must not rely on the command being the only way in. */
  const approveDirectly = (topicId: string) =>
    sql`insert into content.release_topic_approvals (topic_id, approved_by) values (${topicId}, ${person})
      on conflict (topic_id) where revoked_at is null do nothing`.execute(database.db);
  /** Moves every earlier policy decision to yesterday, so the day's cap starts again. */
  const startNewDay = () =>
    sql`update content.revision_reviews set decided_at = decided_at - interval '1 day'
      where decided_by like 'policy:%'`.execute(database.db);

  /** A topic a person approved: approved now, or already by an earlier test. */
  const approved = async (topicId: string) =>
    expect(['approved', 'already_approved']).toContain(
      (await policy().approveTopic({ topicId, approvedBy: person })).kind,
    );

  type Step = { readonly version: string };
  /** The steps of its making, as the Scroll's evidence keeps them. */
  const stepsOf = async (held: Held) =>
    (
      await sql<{ steps: Step[] }>`select provenance->'production'->'steps' as steps from content.asset_provenance
        where asset_id = ${held.assetId}::uuid and revision = ${held.revision}::integer`.execute(database.db)
    ).rows[0]!.steps;
  const setSteps = (held: Held, steps: readonly Step[]) =>
    sql`update content.asset_provenance set provenance = jsonb_set(provenance, '{production,steps}', ${JSON.stringify(steps)}::jsonb)
      where asset_id = ${held.assetId}::uuid and revision = ${held.revision}::integer`.execute(database.db);

  /** A look is a hint the sweep leaves for itself; a test that changes a Scroll under it makes the sweep look again. */
  const forgetLooks = () => sql`delete from content.release_policy_looks`.execute(database.db);

  describe('the topic approval and the switch', () => {
    let seasons: Held;

    it('holds a Scroll the policy would release while the switch is off: the sweep reads nothing and changes nothing', async () => {
      seasons = await ready('seasons-hemispheres');
      expect(await policy().approveTopic({ topicId: 'earth.seasons', approvedBy: person })).toEqual({
        kind: 'approved',
        topicId: 'earth.seasons',
      });
      // On the facts the policy would release it...
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 1, byReason: {} });
      // ...and with the switch off it does not, whatever is approved and passed.
      expect(await policy().sweep({ enabled: false, dailyCap: 5 })).toEqual({ kind: 'off' });
      expect(await reviewOf(seasons)).toMatchObject({ state: 'held', decided_at: null, decided_by: null });
      expect(await assetOf(seasons)).toMatchObject({ status: 'held' });
    });

    it('holds it while its topic is not approved, and again after the approval is revoked', async () => {
      expect(await policy().revokeTopic({ topicId: 'earth.seasons', revokedBy: person })).toEqual({
        kind: 'revoked',
        topicId: 'earth.seasons',
      });
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { topic_not_approved: 1 } });
      expect(await policy().sweep(on)).toMatchObject({ kind: 'swept', considered: 0, released: [] });
      expect(await reviewOf(seasons)).toMatchObject({ state: 'held' });
      // A revocation is kept with who made it; repeating it, or revoking what was never approved, releases and changes nothing.
      expect(await policy().revokeTopic({ topicId: 'earth.seasons', revokedBy: person })).toMatchObject({
        kind: 'already_revoked',
      });
      expect(await policy().revokeTopic({ topicId: 'space.stars', revokedBy: person })).toEqual({
        kind: 'refused',
        reason: 'never_approved',
      });
      expect(await approvalsOf('earth.seasons')).toEqual([
        { approved_by: person, revoked_by: person, revoked_for: 'operator' },
      ]);
      expect(await policy().approveTopic({ topicId: 'earth.seasons', approvedBy: person })).toMatchObject({
        kind: 'approved',
      });
      expect(await policy().approveTopic({ topicId: 'earth.seasons', approvedBy: person })).toMatchObject({
        kind: 'already_approved',
      });
      expect(await approvalsOf('earth.seasons')).toHaveLength(2);
    });

    it('never releases a sensitive topic or one the catalogue does not hold, even with an approval row in place', async () => {
      // The command refuses them...
      expect(await policy().approveTopic({ topicId: 'human-body.immune-system', approvedBy: person })).toEqual({
        kind: 'refused',
        reason: 'sensitive_topic',
        categories: ['medicine', 'health'],
      });
      expect(
        await policy().approveTopic({ topicId: 'history.industrial-revolution', approvedBy: person }),
      ).toMatchObject({ kind: 'refused', reason: 'sensitive_topic' });
      expect(await policy().approveTopic({ topicId: 'earth', approvedBy: person })).toEqual({
        kind: 'refused',
        reason: 'unknown_topic',
      });
      expect(await policy().approveTopic({ topicId: 'earth.seasons.axial-tilt', approvedBy: person })).toEqual({
        kind: 'refused',
        reason: 'unknown_topic',
      });
      // ...and the sweep does not depend on that: a row that got in another way still releases nothing.
      for (const topicId of ['human-body.immune-system', 'astrology.signs']) {
        await setTopic(seasons, topicId);
        await approveDirectly(topicId);
        await forgetLooks();
        expect(await policy().sweep(on)).toMatchObject({
          kind: 'swept',
          considered: 1,
          released: [],
          held: { sensitive: 1 },
        });
        expect(await reviewOf(seasons)).toMatchObject({ state: 'held' });
      }
      await setTopic(seasons, 'earth.seasons');
      await sql`delete from content.release_topic_approvals where topic_id in ('human-body.immune-system', 'astrology.signs')`.execute(
        database.db,
      );
      await forgetLooks();
      expect(await holds()).toMatchObject({ wouldRelease: 1 });
    });

    it('never releases a Scroll whose words are sensitive, in a topic that is not', async () => {
      const original = await database.db
        .selectFrom('content.asset_revisions')
        .select('document')
        .where('asset_id', '=', seasons.assetId)
        .where('revision', '=', seasons.revision)
        .executeTakeFirstOrThrow();
      await sql`update content.asset_revisions
        set document = jsonb_set(document, '{questions,0}', '"Is it legal to sell a seasons forecast?"')
        where asset_id = ${seasons.assetId}::uuid and revision = ${seasons.revision}::integer`.execute(database.db);
      expect(await policy().sweep(on)).toMatchObject({
        kind: 'swept',
        considered: 1,
        released: [],
        held: { sensitive: 1 },
      });
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { sensitive: 1 } });
      await sql`update content.asset_revisions set document = ${JSON.stringify(original.document)}::jsonb
        where asset_id = ${seasons.assetId}::uuid and revision = ${seasons.revision}::integer`.execute(database.db);
      await forgetLooks();
      expect(await holds()).toMatchObject({ wouldRelease: 1 });
    });

    it('holds it when its making did not check the facts, or checked them under another version of the check', async () => {
      const recorded = await stepsOf(seasons);
      const without = recorded.filter((step) => step.version !== FACT_CHECK_VERSION);
      expect(without.length).toBeLessThan(recorded.length);
      for (const steps of [without, [...without, { ...recorded[0]!, version: 'story-fact-check.v0' }]]) {
        await setSteps(seasons, steps);
        expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { facts_not_checked: 1 } });
        expect(await policy().sweep(on)).toMatchObject({ kind: 'swept', considered: 0, released: [] });
      }
      await setSteps(seasons, recorded);
      expect(await holds()).toMatchObject({ wouldRelease: 1 });
    });

    it('holds it when its own check found a picture false, or says something no check of this build says', async () => {
      const ofSeasons = sql`asset_id = ${seasons.assetId}::uuid and revision = ${seasons.revision}::integer`;
      const { rows } = await sql<{ verdicts: Readonly<Record<string, object>> }>`select verdicts
        from content.picture_checks where ${ofSeasons}`.execute(database.db);
      const { verdicts } = rows[0]!;
      const [first] = Object.keys(verdicts);
      const oneFalse = { ...verdicts, [first!]: { verdict: 'false', why: 'a mill of another century', do: '' } };
      const store = (all: object) =>
        sql`update content.picture_checks set verdicts = ${JSON.stringify(all)}::jsonb where ${ofSeasons}`.execute(
          database.db,
        );
      for (const spoilt of [oneFalse, { [first!]: { verdict: 'a word no check of ours says' } }]) {
        await store(spoilt);
        expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { pictures_in_doubt: 1 } });
        expect(await policy().sweep(on)).toMatchObject({ released: [], held: { pictures_in_doubt: 1 } });
        await forgetLooks();
      }
      await store(verdicts);
      expect(await holds()).toMatchObject({ wouldRelease: 1 });
    });

    it('releases an ordinary new Scroll of an approved topic whose check passed, through the review gate, as the policy', async () => {
      const result = await policy().sweep(on);
      expect(result).toEqual({
        kind: 'swept',
        considered: 1,
        released: [{ assetId: seasons.assetId, revision: seasons.revision, topicId: 'earth.seasons' }],
        held: {},
        capReached: false,
      });
      expect(await reviewOf(seasons)).toMatchObject({
        state: 'released',
        decided_by: RELEASE_POLICY.decidedBy,
        reason: null,
      });
      expect((await reviewOf(seasons)).decided_at).toBeInstanceOf(Date);
      expect(RELEASE_POLICY.decidedBy).toMatch(/^policy:/u);
      expect(await assetOf(seasons)).toEqual({ status: 'admitted', revision: seasons.revision });
      const listed = await gate().list({ all: true });
      expect(listed.find((row) => row.assetId === seasons.assetId)).toMatchObject({
        state: 'released',
        decidedBy: RELEASE_POLICY.decidedBy,
        servedRevision: seasons.revision,
      });
      // Nothing left to release; a second sweep changes nothing.
      expect(await policy().sweep(on)).toMatchObject({ kind: 'swept', considered: 0, released: [] });
    });

    it('leaves a replacement of a served Scroll to a person: only a new asset is released by the policy', async () => {
      const second = await ready('seasons-hemispheres');
      expect(await assetOf(second)).toMatchObject({ status: 'admitted', revision: seasons.revision });
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { replaces_served: 1 } });
      expect(await policy().sweep(on)).toMatchObject({ kind: 'swept', considered: 0, released: [] });
      expect(await reviewOf(second)).toMatchObject({ state: 'held' });
      await discard(second);
    });

    it('withdraws a Scroll it released and revokes its topic in one go, with the existing withdrawal', async () => {
      expect(
        await policy().withdraw({ assetId: seasons.assetId, revision: seasons.revision, withdrawnBy: person }),
      ).toEqual({
        kind: 'withdrawn',
        assetId: seasons.assetId,
        revision: seasons.revision,
        topicId: 'earth.seasons',
        approval: 'revoked',
      });
      // The asset is withdrawn, so every read treats it as not served; the review row still says who released it.
      expect(await assetOf(seasons)).toMatchObject({ status: 'withdrawn' });
      expect(await reviewOf(seasons)).toMatchObject({ state: 'released', decided_by: RELEASE_POLICY.decidedBy });
      const listed = await gate().list({ all: true });
      expect(listed.find((row) => row.assetId === seasons.assetId)).toMatchObject({ servedRevision: null });
      expect(await approvalsOf('earth.seasons')).toEqual([
        { approved_by: person, revoked_by: person, revoked_for: 'operator' },
        { approved_by: person, revoked_by: person, revoked_for: 'withdrawal' },
      ]);
      // Who withdrew it, when and what became of the topic's approval are kept; a repeat by another operator keeps the first.
      const audit = await sql<{
        withdrawn_by: string;
        withdrawn_at: Date;
        topic_id: string | null;
        approval: string;
      }>`select withdrawn_by, withdrawn_at, topic_id, approval from content.release_withdrawals
        where asset_id = ${seasons.assetId}::uuid and revision = ${seasons.revision}::integer`.execute(database.db);
      expect(audit.rows).toEqual([
        {
          withdrawn_by: person,
          withdrawn_at: expect.any(Date) as Date,
          topic_id: 'earth.seasons',
          approval: 'revoked',
        },
      ]);
      // Repeating it changes nothing; the topic is no longer approved for the policy.
      expect(
        await policy().withdraw({ assetId: seasons.assetId, revision: seasons.revision, withdrawnBy: person }),
      ).toMatchObject({
        kind: 'already_withdrawn',
        approval: 'already_revoked',
      });
      expect(
        await policy().withdraw({ assetId: seasons.assetId, revision: seasons.revision, withdrawnBy: 'cli:ci-second' }),
      ).toMatchObject({ kind: 'already_withdrawn' });
      expect(
        (
          await sql<{ withdrawn_by: string }>`select withdrawn_by from content.release_withdrawals
            where asset_id = ${seasons.assetId}::uuid`.execute(database.db)
        ).rows,
      ).toEqual([{ withdrawn_by: person }]);
      const later = await ready('seasons-limits');
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { topic_not_approved: 1 } });
      await discard(later);
    });
  });

  describe('the withdrawal leaves a person’s own decisions alone', () => {
    it('refuses a Scroll an operator released, one still held and one that does not exist', async () => {
      const own = await ready('seasons-limits');
      expect(await gate().release({ assetId: own.assetId, revision: own.revision, decidedBy: person })).toMatchObject({
        kind: 'released',
      });
      expect(await policy().withdraw({ ...own, withdrawnBy: person })).toEqual({
        kind: 'refused',
        reason: 'not_auto_released',
      });
      const waiting = await ready('black-hole-horizon');
      expect(await policy().withdraw({ ...waiting, withdrawnBy: person })).toEqual({
        kind: 'refused',
        reason: 'not_auto_released',
      });
      expect(
        await policy().withdraw({ assetId: '00000000-0000-4000-8000-000000000000', revision: 1, withdrawnBy: person }),
      ).toEqual({ kind: 'refused', reason: 'not_found' });
      expect(await assetOf(own)).toMatchObject({ status: 'admitted' });
      await discard(waiting);
    });
  });

  describe('the daily cap', () => {
    it('holds under concurrent sweeps: two sweeps at a cap of one release one Scroll between them, and the next day releases the other', async () => {
      await startNewDay();
      for (const topicId of ['space.stars', 'space.black-holes'])
        expect(await policy().approveTopic({ topicId, approvedBy: person })).toMatchObject({ kind: 'approved' });
      const first = await ready('stars-colour-brightness');
      const second = await ready('black-hole-horizon');
      const capOne = { enabled: true, dailyCap: 1 } as const;
      const results = await Promise.all([policy().sweep(capOne), policy().sweep(capOne)]);
      const released = results.flatMap((result) => (result.kind === 'swept' ? result.released : []));
      expect(released).toHaveLength(1);
      const states = [await reviewOf(first), await reviewOf(second)].map((row) => row.state).toSorted();
      expect(states).toEqual(['held', 'released']);
      // Today's count is the one release, and a further sweep reads that and stops: nothing more goes.
      expect((await policy().status(capOne)).counts).toMatchObject({ releasedToday: 1 });
      expect(await policy().sweep(capOne)).toEqual({
        kind: 'swept',
        considered: 0,
        released: [],
        held: {},
        capReached: true,
      });
      // At a cap of two the second may go.
      expect(await policy().sweep({ enabled: true, dailyCap: 2 })).toMatchObject({ kind: 'swept', released: [{}] });
      expect((await policy().status(on)).counts).toMatchObject({ releasedToday: 2 });
      expect(await policy().sweep({ enabled: true, dailyCap: 2 })).toMatchObject({ capReached: true, released: [] });
    });
  });

  describe('what the policy is told by a model', () => {
    it('lets a raise make a Scroll wait for a person, and keeps it for good', async () => {
      expect(await policy().approveTopic({ topicId: 'space.exoplanets', approvedBy: person })).toMatchObject({
        kind: 'approved',
      });
      const raised = await ready('exoplanet-habitable-zone');
      expect(await holds()).toMatchObject({ wouldRelease: 1 });
      const raise = {
        assetId: raised.assetId,
        revision: raised.revision,
        category: 'safety',
        proposedBy: 'model:ci-risk-reader',
      } as const;
      expect(await policy().proposeRaise(raise)).toBe('recorded');
      expect(await policy().proposeRaise(raise)).toBe('already_recorded');
      expect(await policy().proposeRaise({ ...raise, assetId: '00000000-0000-4000-8000-000000000000' })).toBe(
        'not_under_review',
      );
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { sensitive: 1 } });
      expect(await policy().sweep(on)).toMatchObject({ kind: 'swept', released: [], held: { sensitive: 1 } });
      expect(await reviewOf(raised)).toMatchObject({ state: 'held' });
      // There is no lowering: a raise can be neither changed nor removed.
      await expect(
        sql`update content.release_risk_raises set category = 'law' where asset_id = ${raised.assetId}::uuid`.execute(
          database.db,
        ),
      ).rejects.toThrow(/CONTENT_RELEASE_RAISE_IMMUTABLE/u);
      await expect(
        sql`delete from content.release_risk_raises where asset_id = ${raised.assetId}::uuid`.execute(database.db),
      ).rejects.toThrow(/CONTENT_RELEASE_RAISE_IMMUTABLE/u);
      expect((await policy().status(on)).counts).toMatchObject({ raises: 1 });
      await discard(raised);
    });

    it('releases nothing of a topic the catalogue calls sensitive, produced by the real job and approved by a row', async () => {
      // `human-body` is sensitive through its system.
      const body = await ready('immune-memory');
      await approveDirectly('human-body.immune-system');
      expect(await policy().sweep(on)).toMatchObject({
        kind: 'swept',
        considered: 1,
        released: [],
        held: { sensitive: 1 },
      });
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 0, byReason: { sensitive: 1 } });
      expect(await reviewOf(body)).toMatchObject({ state: 'held' });
      await discard(body);
    });
  });

  describe('the status', () => {
    it('counts the held Scrolls of today apart from those that waited when their format went out of use', async () => {
      const before = (await policy().status(on)).counts;
      await storeOldRow(database.db, { held: true });
      const { counts, held } = await policy().status(on);
      expect(counts).toMatchObject({ held: before.held, heldInOlderFormat: before.heldInOlderFormat + 1 });
      expect(held.evaluated).toBe(counts.held);
    });

    it('is counts only: no asset, no topic and no text', async () => {
      const status = await policy().status({ enabled: false, dailyCap: 5 });
      expect(status).toMatchObject({
        policy: RELEASE_POLICY.id,
        autoRelease: { enabled: false, dailyCap: 5 },
        counts: { releasedByPolicy: 3, withdrawnAfterPolicyRelease: 1, raises: 1 },
      });
      const printed = JSON.stringify(status);
      expect(printed).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/u);
      expect(printed).not.toContain('earth.seasons');
      expect(printed).not.toContain('space.stars');
    });
  });

  describe('the release decision is made inside the release transaction', () => {
    let target: Held;
    const attempt = () => policy().releaseOne(target, on);

    /** The coverage head of the revision gets a new revision: a retraction, or an admission again (the head only moves forward). */
    const moveCoverage = (status: 'retracted' | 'active') =>
      sql`with next as (select max(revision) + 1 as revision from content.coverage_revisions
          where asset_id = ${target.assetId}::uuid and asset_revision = ${target.revision}::integer),
        added as (insert into content.coverage_revisions (asset_id, asset_revision, revision, status, mapping_sha256, command_sha256, semantic_review_reference, mapping)
          select src.asset_id, src.asset_revision, next.revision, ${status}, src.mapping_sha256, src.command_sha256, src.semantic_review_reference, src.mapping
          from content.coverage_revisions src, next
          where src.asset_id = ${target.assetId}::uuid and src.asset_revision = ${target.revision}::integer and src.revision = 1
          returning revision)
        update content.coverage_heads set revision = (select revision from added)
        where asset_id = ${target.assetId}::uuid and asset_revision = ${target.revision}::integer`.execute(database.db);

    it('releases nothing a fact changed after it was read: each fact is read again inside the transaction, and the release is refused with its code', async () => {
      target = await ready('black-hole-formation');
      await approved('space.black-holes');
      // The sweep would find it ready, and the decision on its facts is a release.
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 1, byReason: {} });
      const recorded = await stepsOf(target);
      const document = await database.db
        .selectFrom('content.asset_revisions')
        .select('document')
        .where('asset_id', '=', target.assetId)
        .where('revision', '=', target.revision)
        .executeTakeFirstOrThrow();
      const primary = sql`asset_id = ${target.assetId}::uuid and asset_revision = ${target.revision}::integer and role = 'primary'`;

      const cases: readonly {
        readonly reason: string;
        readonly tamper: () => Promise<unknown>;
        readonly restore: () => Promise<unknown>;
      }[] = [
        {
          reason: 'topic_not_approved',
          tamper: () => policy().revokeTopic({ topicId: 'space.black-holes', revokedBy: person }),
          restore: () => policy().approveTopic({ topicId: 'space.black-holes', approvedBy: person }),
        },
        {
          reason: 'unmapped',
          tamper: () => moveCoverage('retracted'),
          restore: () => moveCoverage('active'),
        },
        {
          reason: 'sensitive',
          tamper: () => setTopic(target, 'human-body.immune-system'),
          restore: () => setTopic(target, 'space.black-holes'),
        },
        {
          reason: 'sensitive',
          tamper: () => setTopic(target, 'astrology.signs'),
          restore: () => setTopic(target, 'space.black-holes'),
        },
        {
          reason: 'no_topic',
          tamper: () => sql`delete from content.encounter_topics where ${primary}`.execute(database.db),
          restore: () =>
            sql`insert into content.encounter_topics (asset_id, asset_revision, topic_id, role, weight)
              values (${target.assetId}::uuid, ${target.revision}::integer, 'space.black-holes', 'primary', 1)`.execute(
              database.db,
            ),
        },
        {
          reason: 'facts_not_checked',
          tamper: () =>
            setSteps(
              target,
              recorded.filter((step) => step.version !== FACT_CHECK_VERSION),
            ),
          restore: () => setSteps(target, recorded),
        },
        {
          reason: 'unreadable',
          tamper: () =>
            sql`update content.asset_revisions set document = '{}'::jsonb where asset_id = ${target.assetId}::uuid and revision = ${target.revision}::integer`.execute(
              database.db,
            ),
          restore: () =>
            sql`update content.asset_revisions set document = ${JSON.stringify(document.document)}::jsonb
              where asset_id = ${target.assetId}::uuid and revision = ${target.revision}::integer`.execute(database.db),
        },
        {
          reason: 'sensitive',
          tamper: () =>
            sql`update content.asset_revisions set document = jsonb_set(document, '{questions,0}', '"Is it legal to feed one?"')
              where asset_id = ${target.assetId}::uuid and revision = ${target.revision}::integer`.execute(database.db),
          restore: () =>
            sql`update content.asset_revisions set document = ${JSON.stringify(document.document)}::jsonb
              where asset_id = ${target.assetId}::uuid and revision = ${target.revision}::integer`.execute(database.db),
        },
      ];
      for (const { reason, tamper, restore } of cases) {
        await tamper();
        try {
          expect(await attempt(), reason).toEqual({ kind: 'refused', reason });
          expect(await reviewOf(target), reason).toMatchObject({ state: 'held', decided_by: null });
          expect(await assetOf(target), reason).toMatchObject({ status: 'held' });
        } finally {
          await restore();
        }
      }
      // The day's cap is read in the transaction too.
      expect(await policy().releaseOne(target, { dailyCap: 0 })).toEqual({
        kind: 'refused',
        reason: 'daily_cap_reached',
      });
      // With every fact restored nothing refuses it: the same facts that were refused one by one now release.
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 1, byReason: {} });
    });

    it('releases it, as the policy and through the review gate, once every fact holds again', async () => {
      const done = await attempt();
      expect(done).toMatchObject({ kind: 'released', assetId: target.assetId, revision: target.revision });
      expect(await reviewOf(target)).toMatchObject({ state: 'released', decided_by: RELEASE_POLICY.decidedBy });
    });

    it('is not told by a raise recorded after the sweep read: the raise is read in the transaction and holds the Scroll for good', async () => {
      const raised = await ready('black-hole-evidence');
      expect(await holds()).toEqual({ evaluated: 1, wouldRelease: 1, byReason: {} });
      await policy().proposeRaise({
        assetId: raised.assetId,
        revision: raised.revision,
        category: 'law',
        proposedBy: 'model:ci-risk-reader',
      });
      expect(await policy().releaseOne(raised, on)).toEqual({ kind: 'refused', reason: 'sensitive' });
      await discard(raised);
    });

    /** Holds a transaction open (its work done, not committed) while `during` runs, then commits it. */
    async function whileHeld(
      work: (trx: Parameters<Parameters<ReturnType<typeof database.db.transaction>['execute']>[0]>[0]) => Promise<void>,
      during: () => Promise<unknown>,
    ) {
      let started!: () => void;
      let finish!: () => void;
      const hasStarted = new Promise<void>((resolve) => (started = resolve));
      const mayFinish = new Promise<void>((resolve) => (finish = resolve));
      const holder = database.db.transaction().execute(async (trx) => {
        await work(trx);
        started();
        await mayFinish;
      });
      await hasStarted;
      const pending = during();
      const settled = await Promise.race([
        pending.then(() => 'done'),
        new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 500)),
      ]);
      finish();
      await holder;
      return { settled, result: await pending };
    }

    it('waits for a revocation that is under way and then refuses: the approval is locked, not remembered', async () => {
      const waiting = await ready('exoplanet-habitable-zone');
      await approved('space.exoplanets');
      target = waiting;
      const { settled, result } = await whileHeld(
        async (trx) => {
          await sql`update content.release_topic_approvals set revoked_by = ${person}, revoked_at = now(), revoked_for = 'operator'
            where topic_id = 'space.exoplanets' and revoked_at is null`.execute(trx);
        },
        () => attempt(),
      );
      expect(settled).toBe('pending');
      expect(result).toEqual({ kind: 'refused', reason: 'topic_not_approved' });
      expect(await reviewOf(waiting)).toMatchObject({ state: 'held' });
    });

    it('waits for a coverage change that is under way and then refuses: the head is read after the asset lock', async () => {
      await approved('space.exoplanets');
      const { settled, result } = await whileHeld(
        async (trx) => {
          // As admission does: the asset's lock first, then the new head.
          await sql`select pg_advisory_xact_lock(hashtextextended(${`content.asset:${target.assetId}`}, 0))`.execute(
            trx,
          );
          await sql`with added as (insert into content.coverage_revisions (asset_id, asset_revision, revision, status, mapping_sha256, command_sha256, semantic_review_reference, mapping)
              select asset_id, asset_revision, 2, 'retracted', mapping_sha256, command_sha256, semantic_review_reference, mapping
              from content.coverage_revisions where asset_id = ${target.assetId}::uuid and asset_revision = ${target.revision}::integer and revision = 1 returning revision)
            update content.coverage_heads set revision = (select revision from added)
            where asset_id = ${target.assetId}::uuid and asset_revision = ${target.revision}::integer`.execute(trx);
        },
        () => attempt(),
      );
      expect(settled).toBe('pending');
      expect(result).toEqual({ kind: 'refused', reason: 'unmapped' });
      await discard(target);
    });
  });

  describe('the sweep pages past revisions that stay held', () => {
    const crowd = 105;
    const clones = sql`with clones as (select n, ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as id from generate_series(1, ${crowd}::integer) n)`;

    it('releases the newest ready Scroll behind more than a page of older ones that stay held, looks at each stuck one once, and reads none of them again', async () => {
      const newest = await ready('black-hole-evidence');
      const topic = 'space.black-holes';
      await approved(topic);
      // A crowd of older held Scrolls in the same approved topic, each ready on every fact that needs no body, and each stuck on one that does: words of a sensitive category.
      const src = sql`src.asset_id = ${newest.assetId}::uuid and src.revision = ${newest.revision}::integer`;
      await sql`${clones} insert into content.assets (id, revision, kind, status) select id, 1, 'scroll', 'held' from clones`.execute(
        database.db,
      );
      await sql`${clones} insert into content.asset_revisions (asset_id, revision, provenance_kind, document_version, document, document_sha256, explanation_unit_id, language, title, reading_facts)
        select clones.id, 1, src.provenance_kind, src.document_version, jsonb_set(src.document, '{questions,0}', '"Is it legal to feed one?"'), src.document_sha256, src.explanation_unit_id, src.language, src.title, src.reading_facts
        from clones cross join content.asset_revisions src where ${src}`.execute(database.db);
      await sql`${clones} insert into content.revision_reviews (asset_id, revision, state, held_at)
        select id, 1, 'held', now() - interval '2 days' + n * interval '1 second' from clones`.execute(database.db);
      await sql`${clones} insert into content.encounter_topics (asset_id, asset_revision, topic_id, role, weight) select id, 1, ${topic}, 'primary', 1 from clones`.execute(
        database.db,
      );
      await sql`${clones} insert into content.coverage_revisions (asset_id, asset_revision, revision, status, mapping_sha256, command_sha256, semantic_review_reference, mapping)
        select clones.id, 1, 1, src.status, src.mapping_sha256, src.command_sha256, src.semantic_review_reference, src.mapping
        from clones cross join content.coverage_revisions src where src.asset_id = ${newest.assetId}::uuid and src.asset_revision = ${newest.revision}::integer and src.revision = 1`.execute(
        database.db,
      );
      await sql`${clones} insert into content.coverage_heads (asset_id, asset_revision, revision) select id, 1, 1 from clones`.execute(
        database.db,
      );
      await sql`${clones} insert into content.asset_provenance (asset_id, revision, provenance_version, provenance)
        select clones.id, 1, src.provenance_version, src.provenance from clones cross join content.asset_provenance src where ${src}`.execute(
        database.db,
      );

      const result = await policy().sweep(on);
      expect(result).toMatchObject({
        kind: 'swept',
        considered: crowd + 1,
        released: [{ assetId: newest.assetId, revision: newest.revision, topicId: topic }],
        held: { sensitive: crowd },
        capReached: false,
      });
      expect(await reviewOf(newest)).toMatchObject({ state: 'released', decided_by: RELEASE_POLICY.decidedBy });
      const looks = await sql<{
        hold_code: string;
        n: number;
      }>`select hold_code, count(*)::integer as n from content.release_policy_looks
        where asset_id::text like '00000000-0000-4000-8000-%' group by hold_code`.execute(database.db);
      expect(looks.rows).toEqual([{ hold_code: 'sensitive', n: crowd }]);

      // The next sweep goes past them: a hold that cannot change under the rules they were judged by is not read again.
      expect(await policy().sweep(on)).toEqual({
        kind: 'swept',
        considered: 0,
        released: [],
        held: {},
        capReached: false,
      });
      // A change of the rules is a reason to look again.
      // The order of a page is the revision least recently looked at first and one never looked at before any, not the oldest hold first: a revision looked at
      // today does not stand in front of one that was not.
      const never = '00000000-0000-4000-8000-000000000050';
      await sql`delete from content.release_policy_looks where asset_id = ${never}::uuid`.execute(database.db);
      const page = await releasePolicyStore.heldSummaries(database.db, {
        factCheckVersion: FACT_CHECK_VERSION,
        onlyReady: true,
        limit: 3,
        paging: { rulesVersion: 'no such rules', lookedBefore: '2100-01-01 00:00:00+00' },
      });
      const leastRecent = await sql<{ asset_id: string }>`select asset_id from content.release_policy_looks
        where asset_id::text like '00000000-0000-4000-8000-%' order by looked_at limit 2`.execute(database.db);
      expect(page.map((entry) => entry.assetId)).toEqual([never, ...leastRecent.rows.map((row) => row.asset_id)]);
      await sql`update content.release_policy_looks set rules_version = 'older rules'`.execute(database.db);
      expect(await policy().sweep(on)).toMatchObject({
        kind: 'swept',
        considered: crowd,
        released: [],
        held: { sensitive: crowd },
      });
    });
  });
});
