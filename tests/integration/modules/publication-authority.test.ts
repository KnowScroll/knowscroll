import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { ProductionReasoningHarness } from '@knowscroll/backend/reasoning';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { fixtureStoryWorker } from '../support/story-worker.js';

const RECIPE = 'greenhouse';
/** An update of one part of the stored evidence of the published revision. */
const evidenceSet = (path: string, value: string): string =>
  `update content.asset_provenance set provenance=jsonb_set(provenance,'${path}',${value}) where asset_id=new.asset_id`;

/**
 * Each fault corrupts one fact the publication hook checks, inside the real publication transaction, and attribution must stay unknown.
 * Deliberately corrupt fixture state, never a migration or a runtime capability.
 */
const FAULTS = {
  no_job: 'delete from content.scroll_production_runs where id=new.id',
  not_published:
    "update content.scroll_production_runs set state='writer',asset_id=null,asset_revision=null,completed_at=null where id=new.id",
  foreign_asset: 'update content.scroll_production_runs set asset_id=gen_random_uuid() where id=new.id',
  wrong_writer_run: 'update content.scroll_production_runs set writer_run_id=gen_random_uuid() where id=new.id',
  wrong_plan_version: evidenceSet('{production,steps,0,version}', '\'"story-plan.foreign"\''),
  wrong_document_version:
    "update content.asset_revisions set document_version='scroll-document.foreign' where asset_id=new.asset_id",
  wrong_evidence_version:
    "update content.asset_provenance set provenance_version='scroll-evidence.foreign' where asset_id=new.asset_id",
  foreign_run: evidenceSet('{production,runId}', 'to_jsonb(gen_random_uuid()::text)'),
  foreign_receipt:
    "update content.scroll_production_runs set outcomes=jsonb_set(outcomes,'{0,attemptId}',to_jsonb(gen_random_uuid()::text)) where id=new.id",
  emptied_receipt:
    "update content.scroll_production_runs set outcomes=jsonb_set(outcomes,'{0,attempts}','[]'::jsonb) where id=new.id",
  fixture_evidence: evidenceSet('{production}', '\'{"kind":"fixture","label":"CI fixture"}\''),
  // A story made here cannot call itself carried in to get around its ledger (D-538).
  carried_evidence: evidenceSet('{production,kind}', '\'"carried"\''),
  foreign_attempt: evidenceSet('{production,steps,0,attemptId}', 'to_jsonb(gen_random_uuid()::text)'),
  foreign_model: evidenceSet('{production,steps,0,model}', '\'"foreign-model"\''),
  wrong_job_version:
    "update content.scroll_production_runs set policy_version='scroll-production.foreign' where id=new.id",
  no_writer_output: 'update content.scroll_production_runs set writer_output=null where id=new.id',
  no_cited_claims: 'update content.scroll_production_runs set claims=null where id=new.id',
  mismatched_revision: 'update content.scroll_production_runs set target_revision=target_revision+1 where id=new.id',
  no_baseline: 'delete from content.discovery_revisions where asset_id=new.asset_id',
  conflicting_topic:
    "insert into content.encounter_topics values(new.asset_id,new.asset_revision,'ci.foreign-topic','primary',1)",
  // A story is held for review, and a held revision rests on its review row, not on the asset's status.
  no_review_row: 'delete from content.revision_reviews where asset_id=new.asset_id',
} as const;

describe('what a published story may claim about itself (CI fixture model, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('publication_authority');
    await sql`update reasoning.production_scopes set enabled=true where id='scroll-supply'`.execute(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const publishing = (
    recipe: RecipeKey,
    harness?: (each: ProductionReasoningHarness) => ProductionReasoningHarness,
  ) => {
    const p = fixtureStoryWorker(database, harness === undefined ? {} : { harness });
    return { p, publish: (resume = false) => p.produce(recipe, false, signal(), resume) };
  };
  const topics = async () =>
    (await database.db.selectFrom('content.encounter_topics').selectAll().execute()).map(
      ({ asset_id, topic_id, role, weight }) => ({ asset_id, topic_id, role, weight }),
    );
  const revisions = () => database.db.selectFrom('content.asset_revisions').select('asset_id').execute();
  const failAt = async (table: string, message: string) => {
    await sql`create function content.ci_fail() returns trigger language plpgsql as ${sql.raw(
      `$$ begin raise exception '${message}'; end $$`,
    )}`.execute(database.db);
    await sql`create trigger ci_fail before insert on ${sql.table(table)} for each row execute function content.ci_fail()`.execute(
      database.db,
    );
    return () => sql`drop trigger ci_fail on ${sql.table(table)}`.execute(database.db);
  };

  it('attributes a newly made story to its recipe, once, and creates no personal evidence', async () => {
    const recipe = RECIPES[RECIPE];
    const { p, publish } = publishing(RECIPE);
    const made = await publish();
    expect(made).toMatchObject({ outcome: 'published', assetId: recipe.assetId });
    const primary = { asset_id: recipe.assetId, topic_id: recipe.topicId, role: 'primary', weight: 1 };
    expect(await topics()).toEqual([primary]);
    expect(
      await database.db
        .selectFrom('content.discovery_revisions')
        .select(['facets', 'attribution_version'])
        .where('asset_id', '=', recipe.assetId)
        .executeTakeFirstOrThrow(),
    ).toEqual({ facets: [recipe.topicId], attribution_version: 'published-scroll-brief-taxonomy.v1' });
    const bytes = () =>
      sql`select row_to_json(r)::text as document,row_to_json(p)::text as evidence from content.asset_revisions r
        join content.asset_provenance p using(asset_id,revision)`.execute(database.db);
    const before = (await bytes()).rows;
    const asked = p.asked.length;
    // The first delivery says that the story is held; a resume reports the settled job.
    const { held, ...settled } = made;
    expect(held).toBe(true);
    expect(await publish(true)).toEqual(settled);
    expect((await bytes()).rows).toEqual(before);
    expect(p.asked).toHaveLength(asked);
    expect(await database.db.selectFrom('identity.universes').select('id').execute()).toEqual([]);
  });

  it('makes distinct stories under one topic', async () => {
    const recipes = ['greenhouse-radiation', 'greenhouse-balance'] as const;
    for (const recipe of recipes) expect(await publishing(recipe).publish()).toMatchObject({ outcome: 'published' });
    const written = await topics();
    expect(written.map(({ asset_id }) => asset_id).sort()).toEqual(recipes.map((key) => RECIPES[key].assetId).sort());
    expect(new Set(written.map(({ topic_id }) => topic_id))).toEqual(new Set(['earth.greenhouse-effect']));
  });

  it.each(Object.entries(FAULTS))(
    'leaves attribution unknown for %s authority (CI fault injection after job publication)',
    async (_fault, statement) => {
      await sql`create function content.ci_publication_fault() returns trigger language plpgsql as $$
        begin ${sql.raw(statement)}; return new; end $$`.execute(database.db);
      await sql`create trigger ci_publication_fault after update of state on content.scroll_production_runs for each row when (new.state='published' and old.state<>'published') execute function content.ci_publication_fault()`.execute(
        database.db,
      );
      await publishing(RECIPE).publish();
      expect((await topics()).filter(({ topic_id }) => topic_id === RECIPES[RECIPE].topicId)).toEqual([]);
      expect(
        await database.db
          .selectFrom('content.discovery_revisions')
          .select('asset_id')
          .where('attribution_version', '=', 'published-scroll-brief-taxonomy.v1')
          .execute(),
      ).toEqual([]);
    },
  );

  it('cannot publish or attribute when the closing of the run does not succeed', async () => {
    const { publish } = publishing(RECIPE, (harness) => ({
      ...harness,
      closeProductionRun: () => Promise.resolve('not_open'),
    }));
    expect((await publish()).outcome).toBe('in_progress');
    expect(await revisions()).toEqual([]);
    expect(await topics()).toEqual([]);
  });

  it.each([
    ['content.encounter_topics', 'CI_TOPIC_PROJECTION_FAILURE'],
    ['content.coverage_revisions', 'CI_COVERAGE_FAILURE'],
  ])(
    'rolls everything back when writing %s fails, then resumes the same paid story without a resend',
    async (table, message) => {
      const mend = await failAt(table, message);
      const { p, publish } = publishing(RECIPE);
      await expect(publish()).rejects.toThrow(message);
      const asked = p.asked.length;
      expect(await revisions()).toEqual([]);
      expect(await topics()).toEqual([]);
      expect(
        await database.db.selectFrom('content.scroll_production_runs').select('state').executeTakeFirstOrThrow(),
      ).toEqual({ state: 'writer' });
      // Every run is still open: the answers they paid for are read again, not asked again.
      const states = await database.db.selectFrom('reasoning.production_runs').select('state').execute();
      expect(new Set(states.map(({ state }) => state))).toEqual(new Set(['admitted']));
      await mend();
      expect((await publish(true)).outcome).toBe('published');
      expect(p.asked).toHaveLength(asked);
      expect(await topics()).toHaveLength(1);
      expect(await database.db.selectFrom('content.coverage_heads').select('revision').execute()).toEqual([
        { revision: 1 },
      ]);
    },
  );

  it('publishes without a planet or coverage when the lineage cannot be verified, and records why', async () => {
    await sql`create function content.ci_fixture_production() returns trigger language plpgsql as $$
      begin
        update content.asset_provenance
          set provenance=jsonb_set(provenance,'{production}','{"kind":"fixture","label":"CI fixture lineage"}')
        where asset_id=new.asset_id and revision=new.revision;
        return new;
      end $$`.execute(database.db);
    await sql`create trigger ci_fixture_production after insert on content.asset_provenance for each row execute function content.ci_fixture_production()`.execute(
      database.db,
    );
    const made = await publishing(RECIPE).publish();
    expect(made.outcome).toBe('published');
    expect(await topics()).toEqual([]);
    expect(await database.db.selectFrom('content.coverage_heads').select('revision').execute()).toEqual([]);
    expect(made.attempts).toContainEqual({ role: 'checks', kind: 'published', code: 'attribution_unverified' });
  });

  it('keeps the persisted recipe-key constraint to the shape of a key; the code-owned plan decides which keys exist', async () => {
    for (const topic of ['__proto__', 'GREENHOUSE', 'greenhouse_radiation', '-greenhouse', 'x'.repeat(65)])
      await expect(
        sql`insert into content.scroll_production_runs (id,topic,policy_version,target_revision,scope_generation,state,writer_run_id) values (gen_random_uuid(),${topic},'CI-unknown',1,1,'research',gen_random_uuid())`.execute(
          database.db,
        ),
      ).rejects.toMatchObject({ code: '23514', constraint: 'scroll_production_runs_topic_check' });
  });
});
