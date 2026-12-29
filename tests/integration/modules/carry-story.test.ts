/**
 * `content carry-story` (D-538) on real PostgreSQL: a story that was finished elsewhere goes into the library held for review, by the checks and
 * the storing of a story that is made here, and says that it was carried in.
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  appendRelease,
  makeCarryStory,
  makeReviewGate,
  makeSharePictures,
  readDiscoveryCandidates,
  readLibraryStatus,
} from '@knowscroll/backend/modules/content/nest-providers';
import { coverOf, readScroll } from '@knowscroll/scroll-model';
import { carryStoryCommand } from '../../../apps/worker/src/carry-operator.js';
import { releasePolicyStore } from '../../../packages/backend/src/modules/content/adapters/release-policy-store.js';
import { FACT_CHECK_VERSION } from '../../../packages/backend/src/modules/content/production/story/index.js';
import type { CarriedStory } from '../../../packages/backend/src/modules/content/production/carrying/carried-story.js';
import { storyClient } from '../support/capabilities.js';
import { CARRIED_FILE, carriedStory, rowsOfStories, storeCarriedRecipe } from '../support/carried-story.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { silent } from '../support/fixture-model.js';
import { seedPerson } from '../support/fixtures.js';

describe('carrying a finished story in from a file (real PostgreSQL, a real file of the model tests)', () => {
  let database: TestDatabase<Database>;
  let story: CarriedStory;
  let recipe: Awaited<ReturnType<typeof storeCarriedRecipe>>;
  beforeEach(async () => {
    database = await createTestDatabase<Database>('carry_story');
    story = await carriedStory();
    recipe = await storeCarriedRecipe(database.db, story);
  });
  afterEach(async () => {
    await database.drop();
  });

  const carry = (file: unknown = story, options: { dryRun?: boolean; withDoubts?: boolean } = {}) =>
    makeCarryStory(database.db)({ file, carriedBy: 'cli:ci', dryRun: false, withDoubts: false, ...options });
  const standing = async () => (await readLibraryStatus(database.db, [recipe.key as `gen-${string}`]))[0];
  const gate = () => makeReviewGate(database.db);
  const offered = async () => {
    const reader = await seedPerson(database.db);
    const entered = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(reader.authority, (scope) =>
      readDiscoveryCandidates(scope, { languages: ['en'], formats: ['scroll'], capabilities: storyClient, limit: 100 }),
    );
    if (entered.kind !== 'entered') throw new Error('CI scope refused');
    return entered.value;
  };
  /** Refused with these codes, and not one row more than before. */
  async function refuses(file: unknown, codes: readonly unknown[]) {
    const before = await rowsOfStories(database.db);
    expect(await carry(file)).toEqual({ outcome: 'refused', codes });
    expect(await rowsOfStories(database.db)).toEqual(before);
  }

  it('stores it held, and nobody is served it', async () => {
    expect(await carry()).toEqual({
      outcome: 'carried',
      recipe: recipe.key,
      take: 1,
      assetId: recipe.assetId,
      revision: 1,
      doubts: [],
    });
    expect(await standing()).toMatchObject({ state: 'held', takes: 1 });
    expect(await offered()).toEqual([]);
    expect(await gate().list({ all: false })).toMatchObject([
      { recipe: recipe.key, assetId: recipe.assetId, state: 'held', servedRevision: null },
    ]);
  });

  it('says who really made it and who carried it in, and claims no run of this world', async () => {
    await carry();
    const { provenance } = await database.db
      .selectFrom('content.asset_provenance')
      .select('provenance')
      .executeTakeFirstOrThrow();
    expect(provenance).toMatchObject({ production: { kind: 'carried', ...story.made } });
    expect(new Set(story.made.steps.map(({ model }) => model))).toContain('MiniMax-M3.1-Flash');
    const job = await database.db.selectFrom('content.scroll_production_runs').selectAll().executeTakeFirstOrThrow();
    expect(job.outcomes).toEqual([
      { role: 'operator', kind: 'carried', by: 'cli:ci' },
      { role: 'checks', kind: 'published', code: 'held_for_review' },
    ]);
    expect(await database.db.selectFrom('reasoning.production_runs').select('id').execute()).toEqual([]);
    const placed = await database.db
      .selectFrom('content.discovery_revisions')
      .select(['facets', 'attribution_version'])
      .executeTakeFirstOrThrow();
    expect(placed).toEqual({ facets: [recipe.topicId], attribution_version: 'carried-scroll-brief-taxonomy.v1' });
  });

  it('is served once a person releases it: by its topic, with its cover, its link picture and its evidence', async () => {
    await carry();
    const ref = { assetId: recipe.assetId, revision: 1 };
    expect(await gate().release({ ...ref, decidedBy: 'cli:ci-reviewer' })).toMatchObject({ kind: 'released' });
    expect(await standing()).toMatchObject({ state: 'published' });
    expect((await offered()).map(({ assetId, assetRevision }) => [assetId, assetRevision])).toEqual([
      [recipe.assetId, 1],
    ]);
    const { rows } = await sql<{ topic_id: string }>`select topic_id from content.encounter_topics
      where asset_id = ${recipe.assetId}::uuid and role = 'primary'`.execute(database.db);
    expect(rows).toEqual([{ topic_id: recipe.topicId }]);
    const { document } = await database.db
      .selectFrom('content.asset_revisions')
      .select('document')
      .executeTakeFirstOrThrow();
    const read = readScroll(document);
    if (read.kind !== 'valid') throw new Error('CI expected a readable story');
    expect(read.scroll.title).toBe(story.finished.told.story.title);
    expect(coverOf(read.scroll)).toBeDefined();
    const picture = await makeSharePictures(database.db).read({ assetId: recipe.assetId, assetRevision: 1 });
    expect(picture && Buffer.from(picture).toString('base64')).toBe(story.share);
    const shown = await gate().show({ assetId: recipe.assetId, revision: 1, withSources: true });
    expect(shown).toMatchObject({ kind: 'shown' });
    expect(shown.kind === 'shown' && shown.text).toContain('https://en.wikipedia.org/wiki/Geyser');
  });

  it('always waits for a person: its own word for its fact check does not let the release policy have it', async () => {
    const checked = { version: FACT_CHECK_VERSION, model: 'some-model', attemptId: 'a-fact-check' };
    const [plan] = story.made.steps;
    if (plan === undefined) throw new Error('CI expected a plan');
    await carry({ ...story, made: { ...story.made, steps: [plan, checked] } });
    const held = () =>
      releasePolicyStore.heldSummaries(database.db, {
        factCheckVersion: FACT_CHECK_VERSION,
        onlyReady: false,
        limit: 10,
      });
    expect(await held()).toMatchObject([{ assetId: recipe.assetId, mapped: true, factsChecked: false }]);
  });

  it('is stored once however often it is carried, also after its release', async () => {
    await carry();
    const before = await rowsOfStories(database.db);
    const again = { outcome: 'already_carried', recipe: recipe.key, take: 1, assetId: recipe.assetId, revision: 1 };
    expect(await carry()).toEqual({ ...again, recipeState: 'held' });
    await gate().release({ assetId: recipe.assetId, revision: 1, decidedBy: 'cli:ci-reviewer' });
    expect(await carry()).toEqual({ ...again, recipeState: 'published' });
    expect(await rowsOfStories(database.db)).toEqual(before);
  });

  it('is stored once when two carry it at the same moment', async () => {
    const outcomes = (await Promise.all([carry(), carry()])).map(({ outcome }) => outcome);
    expect(outcomes.filter((outcome) => outcome === 'carried')).toHaveLength(1);
    expect(await rowsOfStories(database.db)).toMatchObject({ jobs: 1, revisions: 1 });
  });

  it('writes nothing in a dry run, and says what it would do or why it would not', async () => {
    const before = await rowsOfStories(database.db);
    expect(await carry(story, { dryRun: true })).toMatchObject({ outcome: 'would_carry', take: 1, revision: 1 });
    expect(await rowsOfStories(database.db)).toEqual(before);
    await carry();
    expect(await carry(story, { dryRun: true })).toMatchObject({ outcome: 'already_carried' });
  });

  it('becomes the next take and the next revision after a rejected one', async () => {
    await carry();
    await gate().reject({ assetId: recipe.assetId, revision: 1, decidedBy: 'cli:ci-reviewer', reason: 'CI' });
    expect(await carry()).toMatchObject({ outcome: 'already_carried', recipeState: 'retryable' });
    const other = { ...story, made: { ...story.made, runId: 'another-run' } };
    expect(await carry(other)).toMatchObject({ outcome: 'carried', take: 2, revision: 2 });
  });

  describe('is refused, with a code and with nothing written,', () => {
    it('when a figure was put into its words by hand', async () => {
      const { told } = story.finished;
      const [first, ...rest] = told.story.paragraphs;
      if (first === undefined || !('text' in first)) throw new Error('CI expected a told paragraph');
      const changed = { ...first, text: `${first.text} It has done so since 1890.` };
      const file = {
        ...story,
        finished: { ...story.finished, told: { ...told, story: { ...told.story, paragraphs: [changed, ...rest] } } },
      };
      await refuses(file, [expect.stringMatching(/^story_facts:/u)]);
    });

    it('when a page is not the page that was read', async () => {
      const [page, ...others] = story.pages;
      const [passage, ...rest] = page?.passages ?? [];
      if (page === undefined || passage === undefined) throw new Error('CI expected a page');
      const changed = { ...page, passages: [{ ...passage, text: `${passage.text} And more.` }, ...rest] };
      await refuses({ ...story, pages: [changed, ...others] }, ['research_integrity']);
    });

    it('when its thread is on none of its pictures', async () => {
      const { stages } = story.finished.staging;
      const withoutIt = stages.map((stage) => (stage.kind === 'sketch' ? { ...stage, thread: false } : stage));
      const staging = { ...story.finished.staging, stages: withoutIt, thread: 'nowhere' };
      await refuses({ ...story, finished: { ...story.finished, staging } }, [
        // The yellow marks of its two sketches are left without a thread as well.
        expect.stringContaining('drawing.marks'),
        expect.stringContaining('drawing.marks'),
        expect.stringContaining('staging.thread'),
      ]);
    });

    it('when no recipe has its key, or its pages are of another recipe', async () => {
      await refuses({ ...story, recipe: { ...story.recipe, key: 'no-such-recipe' } }, ['unknown_recipe']);
      await refuses({ ...story, recipe: { ...story.recipe, key: 'greenhouse' } }, ['pages_of_another_recipe']);
    });

    it('when its recipe was retired', async () => {
      await sql`update content.recipes set status = 'retired'`.execute(database.db);
      await refuses(story, ['unknown_recipe']);
    });

    it('when another production version made it', async () => {
      const older = { ...story, recipe: { ...story.recipe, version: 'scroll-production-v3.v9' } };
      await refuses(older, ['production_version_refused']);
    });

    it('when its recipe has a story that waits or is served', async () => {
      await carry();
      const other = { ...story, made: { ...story.made, runId: 'another-run' } };
      await refuses(other, ['recipe_waits_for_review']);
      await gate().release({ assetId: recipe.assetId, revision: 1, decidedBy: 'cli:ci-reviewer' });
      await refuses(other, ['recipe_has_story']);
    });

    it('when its asset was withdrawn', async () => {
      await sql`insert into content.assets (id, kind, status, revision)
        values (${recipe.assetId}::uuid, 'scroll', 'withdrawn', 1)`.execute(database.db);
      await refuses(story, ['asset_withdrawn']);
    });

    it('when its topic was retired', async () => {
      const retired = await appendRelease(database.db, [{ kind: 'retire', nodeId: recipe.topicId }], 'operator');
      expect(retired).toMatchObject({ kind: 'appended' });
      await refuses(story, ['topic_retired']);
    });

    it('when its link picture is no picture of the right size', async () => {
      await refuses({ ...story, share: Buffer.from('no picture').toString('base64') }, ['share_picture_refused']);
    });

    it('when the file holds anything else than a carried story', async () => {
      await refuses({ ...story, note: 'more' }, ['file_invalid:$']);
      await refuses({ ...story, made: { ...story.made, steps: [] } }, ['file_invalid:made.steps']);
    });
  });

  it('refuses a picture that is false, unreadable or unjudged, unless the doubts are taken along', async () => {
    const { p1, p3, p4, ...good } = story.finished.verdicts;
    if (p1 === undefined || p3 === undefined || p4 === undefined) throw new Error('CI expected three verdicts');
    const verdicts = { ...good, p1: { ...p1, verdict: 'false' }, p3: { ...p3, verdict: 'unreadable' } };
    const doubtful = { ...story, finished: { ...story.finished, verdicts } };
    const doubts = ['picture_false:p1', 'picture_unreadable:p3', 'picture_unchecked:p4'];
    await refuses(doubtful, doubts);
    expect(await carry(doubtful, { withDoubts: true })).toMatchObject({ outcome: 'carried', doubts });
  });

  describe('the command', () => {
    const names = ['KS_WORLD', 'DATABASE_URL'];
    const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
    const printed: Record<string, unknown>[] = [];
    const command = (file: string, dryRun = false) =>
      carryStoryCommand(
        { file, dryRun, withDoubts: false, carriedBy: 'cli:ci' },
        (line) => void printed.push(line),
        silent,
      );
    beforeEach(() => {
      printed.length = 0;
      process.env['KS_WORLD'] = 'ci';
      // The operator's configuration wants a password in the URL; the disposable server trusts every connection.
      process.env['DATABASE_URL'] = database.settings.url.replace('//postgres@', '//postgres:ci@');
    });
    afterEach(() => {
      for (const name of names)
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
    });

    it('ends well when it carried the file or had it already, and with 2 when it refuses', async () => {
      const file = fileURLToPath(CARRIED_FILE);
      expect(await command(file, true)).toBe(0);
      expect(await command(file)).toBe(0);
      expect(await command(file)).toBe(0);
      expect(printed.map(({ outcome }) => outcome)).toEqual(['would_carry', 'carried', 'already_carried']);
      expect(await command(`/no/such/${randomUUID()}.json`)).toBe(2);
      expect(printed.at(-1)).toMatchObject({ outcome: 'refused', codes: ['file_unreadable'] });
    });
  });
});
