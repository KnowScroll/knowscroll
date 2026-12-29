import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { produceScrollJob } from '@knowscroll/backend/modules/content';
import { makeReviewGate, makeSharePictures } from '@knowscroll/backend/modules/content/nest-providers';
import { STORY_PLAN_VERSION } from '../../../packages/backend/src/modules/content/production/story/index.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal, silent } from '../support/fixture-model.js';
import {
  produceLibraryCommand,
  productionStatusCommand,
  regenerateCommand,
} from '../../../apps/worker/src/library-operator.js';
import { answerOfStory, answerWithNewThing, answerWithSketch, stepOf } from '../support/story-model.js';
import { fixtureStoryWorker, type StoryAnswer } from '../support/story-worker.js';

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

  /** A role may fail five times a day, and the questions of a story that are under way count, too. */
  const nextDay = () => sql`update reasoning.usage_receipts set budget_window = budget_window - 1`.execute(database.db);
  function maker(answer?: StoryAnswer, budget = plenty) {
    const { asked, planned, waited, produce, run } = fixtureStoryWorker(database, {
      ...(answer === undefined ? {} : { answer }),
      budget,
    });
    return { asked, planned, waited, run, make: (resume = false) => produce(TOPIC, false, signal(), resume) };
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
    expect(topic_id).toBe(RECIPES[TOPIC].topicId);
    const review = await makeReviewGate(database.db).show({ assetId, withSources: true });
    expect(review.kind === 'shown' && review.text.match(/PICTURE CHECK.*/gu)).toEqual([
      'PICTURE CHECK: weak. Nobody is writing.',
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

  it('has no picture looked at twice when it goes on after a stop, whatever its photograph looks like now', async () => {
    const away = maker((user) =>
      stepOf(user).startsWith('right-fitted') ? { kind: 'server_error' } : answerWithNewThing(user),
    );
    expect(await away.make()).toMatchObject({ outcome: 'paused' });
    expect(away.asked).toContain('seen-0-0');
    await nextDay();
    const back = maker(answerWithNewThing);
    expect(await back.make(true)).toMatchObject({ outcome: 'published' });
    expect(back.asked).not.toContain('seen-0-0');
    expect(back.asked.filter((step) => away.asked.includes(step) && !step.startsWith('right-fitted'))).toEqual([]);
  });

  it('ends a story whose facts nobody could check, and keeps nothing of it', async () => {
    const { make } = maker((user) =>
      stepOf(user).startsWith('facts') ? { kind: 'success', text: '{"sentences": []}' } : answerOfStory(user),
    );
    expect(await make()).toMatchObject({ outcome: 'rejected', codes: ['story_check_unreadable'] });
    expect(await openRuns()).toBe(0);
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
    expect(once.waited).toEqual([20_000]);
  });

  it('pauses while the provider is away, and goes on with every answer it has when it is back', async () => {
    const away = maker((user) =>
      stepOf(user) === 'edit' ? { kind: 'server_error', status: 503 } : answerOfStory(user),
    );
    expect(await away.make()).toMatchObject({ outcome: 'paused', codes: ['HTTP_503'] });
    expect(away.asked).toEqual(['plan', 'draft', 'edit', 'edit', 'edit']);
    expect(away.waited).toEqual([20_000, 120_000]);
    await nextDay();
    const back = maker();
    expect(await back.make(true)).toMatchObject({ outcome: 'published' });
    expect(back.asked[0]).toBe('edit');
    expect(back.waited).toEqual([]);
    expect(await openRuns()).toBe(0);
  });

  it('pauses, and does not refuse the story, when the worker is told to stop between two tries', async () => {
    const stop = new AbortController();
    const stopping = maker((user) => {
      if (stepOf(user) !== 'draft') return answerOfStory(user);
      stop.abort(new Error('CI: the worker stops'));
      return { kind: 'not_connected' };
    });
    await expect(stopping.run(produceScrollJob(TOPIC), { signal: stop.signal })).rejects.toThrow('the worker stops');
    expect(await maker().make(true)).toMatchObject({ outcome: 'published' });
  });

  it('draws a machine from a program, which is an answer that is no JSON', async () => {
    const { make } = maker(answerWithSketch);
    const made = await make();
    expect(made).toMatchObject({ outcome: 'published' });
    const { document } = await database.db
      .selectFrom('content.asset_revisions')
      .select('document')
      .where('asset_id', '=', made.assetId ?? '')
      .executeTakeFirstOrThrow();
    expect(document).toMatchObject({
      staging: { stages: expect.arrayContaining([expect.objectContaining({ kind: 'sketch' })]) as unknown },
    });
  });

  it('asks once more when an answer was lost on its way, and never closes the lost one', async () => {
    let lost = false;
    const once = maker((user) => {
      if (stepOf(user) !== 'edit' || lost) return answerOfStory(user);
      lost = true;
      return { kind: 'timeout_after_dispatch' };
    });
    expect(await once.make()).toMatchObject({ outcome: 'published' });
    expect(once.asked.filter((step) => step === 'edit')).toHaveLength(2);
    expect(await openRuns()).toBe(1);
  });

  it('ends as unknown when the second answer is lost too', async () => {
    const lost = maker((user) => (stepOf(user) === 'edit' ? { kind: 'timeout_after_dispatch' } : answerOfStory(user)));
    expect(await lost.make()).toMatchObject({ outcome: 'unknown' });
    expect(await openRuns()).toBeGreaterThan(0);
  });

  it('asks nothing in a second delivery while the first one works, and nothing after it', async () => {
    let answerPlan = () => {};
    const planAsked = new Promise<void>((asked) => {
      answerPlan = asked;
    });
    let goOn = () => {};
    const held = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    const first = maker(async (user) => {
      if (stepOf(user) === 'plan') {
        answerPlan();
        await held;
      }
      return answerOfStory(user);
    });
    const working = first.run(produceScrollJob(TOPIC), { signal: signal() });
    await planAsked;
    const second = maker();
    // The claim of the first was lost, and the queue gave the job to another worker: it says so and comes again later.
    await expect(second.run(produceScrollJob(TOPIC), { signal: signal() })).rejects.toThrow();
    goOn();
    expect(await working).toMatchObject({ kind: 'finished', result: { outcome: 'published', held: true } });
    expect(await second.run(produceScrollJob(TOPIC), { signal: signal() })).toMatchObject({
      result: { outcome: 'published' },
    });
    expect(second.asked).toEqual([]);
  });

  it('says why when the research holds no story', async () => {
    const { make } = maker(() => ({ kind: 'success', text: '{"noStory": "Nobody is named."}' }));
    expect(await make()).toMatchObject({ outcome: 'rejected', codes: ['story_none'] });
    expect(await openRuns()).toBe(0);
  });

  describe('the commands of the operator, over this database', () => {
    const printed: Record<string, unknown>[] = [];
    const print = (line: Record<string, unknown>) => void printed.push(line);
    const names = ['KS_WORLD', 'DATABASE_URL', 'KS_SCROLL_PRODUCTION_GENERATION'];
    const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
    beforeEach(() => {
      printed.length = 0;
      process.env['KS_WORLD'] = 'ci';
      // The operator's configuration wants a password in the URL; the disposable server trusts every connection.
      process.env['DATABASE_URL'] = database.settings.url.replace('//postgres@', '//postgres:ci@');
      process.env['KS_SCROLL_PRODUCTION_GENERATION'] = '1';
    });
    afterEach(() => {
      for (const name of names)
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
    });

    it('order a story for a recipe that has none, and another take once its story is served', async () => {
      const wanted = [{ recipe: TOPIC, take: 1 }];
      expect(await produceLibraryCommand({ only: TOPIC, dryRun: true }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({ wouldQueue: wanted, skipped: [] });
      const made = await maker().make();
      const assetId = made.assetId ?? '';
      await makeReviewGate(database.db).release({ assetId, revision: 1, decidedBy: 'cli:ci-reviewer' });
      expect(await productionStatusCommand({ only: TOPIC }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({ recipes: [{ recipe: TOPIC, state: 'published', takes: 1 }] });
      expect(await produceLibraryCommand({ only: TOPIC, dryRun: true }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({ wouldQueue: [] });
      expect(await regenerateCommand({ only: TOPIC, dryRun: true }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({ wouldQueue: [{ recipe: TOPIC, take: 2 }] });
    });
  });
});
