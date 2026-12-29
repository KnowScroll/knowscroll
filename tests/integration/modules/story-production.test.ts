import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import type { LookRequest } from '@knowscroll/backend/modules/content';
import {
  makeReviewGate,
  makeSharePictures,
  produceScrollUseCase,
} from '@knowscroll/backend/modules/content/nest-providers';
import {
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';
import { STORY_PLAN_VERSION } from '../../../packages/backend/src/modules/content/production/story/index.js';
import { TOPICS } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel, fixtureSettings, signal, silent } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { answerOfStory, seenBy, stepOf, storyResearchFor } from '../support/story-model.js';

const TOPIC = 'industrial-towns';
const plenty = { requestsPerDay: 1_000, tokensPerDay: 100_000_000 };

describe('making a story (CI fixture model, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('story_production');
    await sql`update reasoning.production_scopes set enabled=true where id='scroll-supply'`.execute(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  function maker(answer: (user: string) => FixtureScenario = answerOfStory, budget = plenty) {
    const asked: string[] = [];
    const planned: string[] = [];
    const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5_000 });
    const harnessOver = (model: ModelPort) =>
      makeProductionReasoningHarness(
        postgresProductionHarnessPorts({
          db: database.db,
          withProductionScope: withScope,
          enabled: true,
          model,
          logEvent: silent,
          settings: fixtureSettings,
        }),
      );
    const named = (model: string, script: (user: string) => FixtureScenario): ModelPort => ({
      ...fixtureModel((_sequence, call) => {
        const step = stepOf(call.request.user);
        asked.push(step);
        if (step.startsWith('plan')) planned.push(call.request.user);
        return script(call.request.user);
      }),
      provider: 'minimax',
      model,
    });
    const harness = harnessOver(named('MiniMax-M3.1-Flash', answer));
    const produce = produceScrollUseCase({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: 1 },
      withScope,
      harness,
      model: 'MiniMax-M3.1-Flash',
      research: (url, characters) => Promise.resolve(storyResearchFor(url, characters)),
      story: {
        harness,
        model: 'MiniMax-M3.1-Flash',
        eyeModel: 'MiniMax-M3',
        eyeFor: (request: LookRequest) =>
          harnessOver(named('MiniMax-M3', () => ({ kind: 'success', text: seenBy(request) }))),
        // A changed beat is a changed picture; nothing is drawn here (`story-stills.test.ts` draws).
        draw: ({ stages }) =>
          Promise.resolve(
            stages.flatMap(({ beats }) =>
              beats
                .filter((beat) => !('shot' in beat && beat.shot === 'quote'))
                .map((beat) => ({ paragraph: beat.p, jpeg: Buffer.from(JSON.stringify(beat)).toString('base64') })),
            ),
          ),
        photographForLinks: ({ title }) => Promise.resolve(Buffer.from(title)),
        budget,
      },
    });
    return { asked, planned, make: (resume = false) => produce(TOPIC, false, signal(), resume, 1, 'story') };
  }
  const openRuns = async () =>
    (
      await sql<{
        open: number;
      }>`select count(*)::int as open from reasoning.production_runs where state = 'admitted'`.execute(database.db)
    ).rows[0]?.open;

  it('stores it held, with its evidence, its place on the map and what was said about its pictures', async () => {
    const { make } = maker();
    const made = await make();
    expect(made).toMatchObject({ outcome: 'published', held: true, revision: 1 });
    const assetId = made.assetId ?? '';
    const stored = await database.db
      .selectFrom('content.asset_revisions as revision')
      .innerJoin('content.asset_provenance as provenance', (join) =>
        join
          .onRef('provenance.asset_id', '=', 'revision.asset_id')
          .onRef('provenance.revision', '=', 'revision.revision'),
      )
      .innerJoin('content.revision_reviews as review', (join) =>
        join.onRef('review.asset_id', '=', 'revision.asset_id').onRef('review.revision', '=', 'revision.revision'),
      )
      .select(['revision.document_version', 'provenance.provenance', 'review.state'])
      .where('revision.asset_id', '=', assetId)
      .executeTakeFirstOrThrow();
    expect(stored).toMatchObject({ document_version: 'scroll-document.v4', state: 'held' });
    // The plan first: the job names its run.
    expect(stored).toHaveProperty('provenance.production.steps[0].version', STORY_PLAN_VERSION);
    const { topic_id } = await database.db
      .selectFrom('content.encounter_topics')
      .select('topic_id')
      .where('asset_id', '=', assetId)
      .executeTakeFirstOrThrow();
    expect(topic_id).toBe(TOPICS[TOPIC].topicId);
    const review = await makeReviewGate(database.db).show({ assetId, withSources: true });
    expect(review.kind === 'shown' && review.text.match(/PICTURE CHECK.*/gu)).toEqual([
      'PICTURE CHECK: weak. The riders are small.',
    ]);
    const picture = await makeSharePictures(database.db).read({ assetId, assetRevision: 1 });
    expect(picture?.length).toBeGreaterThan(0);
    expect(await openRuns()).toBe(0);
  });

  it('looks for the story in the whole of long pages: 240 passages from up to 40,000 letters of each', async () => {
    const { make, planned } = maker();
    expect(await make()).toMatchObject({ outcome: 'published' });
    const { research } = await sql<{ research: { passages: { text: string }[] }[] }>`
      select research from content.scroll_production_runs`
      .execute(database.db)
      .then(({ rows }) => rows[0] ?? { research: [] });
    const lettersOf = (page: (typeof research)[number]) =>
      page.passages.reduce((sum, { text }) => sum + text.length, 0);
    for (const page of research) expect(lettersOf(page)).toBeGreaterThan(35_000);
    // What is kept is what is asked: the last passage a story may use is in the question, and none after it.
    expect(planned[0]).toContain('[e240]');
    expect(planned[0]).not.toContain('[e241]');
    expect(planned[0]?.length).toBeGreaterThan(60_000);
  });

  it('goes on where it stopped, and pays for no answer twice', async () => {
    const budgetForWords = { ...plenty, requestsPerDay: 3 };
    const first = maker(answerOfStory, budgetForWords);
    expect(await first.make()).toMatchObject({ outcome: 'paused', codes: ['budget_role_requests'] });
    const second = maker();
    expect(await second.make(true)).toMatchObject({ outcome: 'published' });
    expect(first.asked).toEqual(['plan', 'draft', 'edit']);
    expect(second.asked).not.toContain('plan');
    expect(second.asked).not.toContain('edit');
  });

  it('asks once more when the provider refuses', async () => {
    let refused = false;
    const once = maker((user) => {
      if (stepOf(user) !== 'draft' || refused) return answerOfStory(user);
      refused = true;
      return { kind: 'server_error' };
    });
    expect(await once.make()).toMatchObject({ outcome: 'published' });
    expect(once.asked.filter((step) => step === 'draft')).toHaveLength(2);
  });

  it('ends as unknown when an answer may still be on its way', async () => {
    const lost = maker((user) => (stepOf(user) === 'edit' ? { kind: 'timeout_after_dispatch' } : answerOfStory(user)));
    expect(await lost.make()).toMatchObject({ outcome: 'unknown' });
    expect(await openRuns()).toBeGreaterThan(0);
  });

  it('says why when the research holds no story', async () => {
    const { make } = maker(() => ({ kind: 'success', text: '{"noStory": "Nobody is named."}' }));
    expect(await make()).toMatchObject({ outcome: 'rejected', codes: ['story_none'] });
    expect(await openRuns()).toBe(0);
  });
});
