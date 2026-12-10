import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  composeCutroomV2Operator,
  postgresCutroomV2Ledger,
  readDiscoveryCandidates,
  readEncounterTopics,
  readExactEncounter,
} from '@knowscroll/backend/modules/content/nest-providers';
import { RECIPES, RECIPE_KEYS } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { claimsOf, resultFor, seedTwinProvenance } from '../support/cutroom-v2-twin.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { makeClip, measureMp4, startFakeCutroomV2, type FakeCutroomV2 } from '../support/fake-cutroom-v2.js';
import { seedPerson } from '../support/fixtures.js';
import { seedDocumentV3 } from '../support/scroll-v3.js';
import { textCapabilities } from '../support/scroll.js';

/**
 * A Reel ordered from cutroom-v2 (#912, #906), as Explore sees it: offered beside its twin Scroll as one explanation unit in two
 * formats. Fixtures only: a fake cutroom-v2, a disposable database and a small generated clip; no engine, no provider, no spend.
 */
const ffprobe =
  ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) => existsSync(path)) ??
  'ffprobe';
/** The recipe of scroll-model's labelled document v3 fixture, `seasons`: its twin is stored as a real, servable Scroll. */
const recipeKey = RECIPE_KEYS.find((key) => key === 'seasons')!;
const recipe = RECIPES[recipeKey];
/** A client that renders both formats: the text family and Reels. */
const capabilities = {
  ...textCapabilities,
  documentSchemas: ['scroll-document.v1', 'scroll-document.v2', 'scroll-document.v3', 'reel-document.v1'],
};

describe('a Reel made by cutroom-v2, as Explore sees it', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('cutroom_v2_explore');
    root = await mkdtemp(join(tmpdir(), 'ks-cutroom-v2-explore-'));
    fake = await startFakeCutroomV2();
  });
  afterAll(async () => {
    await fake.close();
    await database.drop();
    await rm(root, { recursive: true, force: true });
  });

  it('is offered beside its twin Scroll as one explanation unit in two formats, each ready to switch to', async () => {
    const db = database.db;
    await db
      .insertInto('content.assets')
      .values({ id: recipe.assetId, revision: 1, kind: 'scroll', status: 'admitted' })
      .execute();
    await seedDocumentV3(db, 'seasons-v3-ci', { assetId: recipe.assetId, revision: 1, unit: recipe.explanationUnitId });
    await seedTwinProvenance(db, recipe.assetId, claimsOf(8));
    const clipPath = join(root, 'clip.mp4');
    await makeClip(clipPath, 21);
    const clip = await measureMp4(clipPath, ffprobe);
    const operator = composeCutroomV2Operator(db, {
      world: 'ci',
      origin: fake.url,
      token: fake.token,
      mediaRoot: join(root, 'media'),
      ffprobePath: ffprobe,
      dispatchGraceMs: 0,
    });

    // The real path: order from the twin's claims, the engine makes the job, the approved cut is followed and published.
    const ordered = await operator.order({ recipeKey });
    if (ordered.kind !== 'accepted') throw new Error(`order refused: ${JSON.stringify(ordered)}`);
    const jobId = ordered.attempt.jobId!;
    const order = (await postgresCutroomV2Ledger(db).readOrder(ordered.orderId))!;
    fake.jobs.get(jobId)!.mp4Path = clipPath;
    fake.finish(jobId, { result: resultFor({ jobId, requestId: ordered.attempt.requestId }, order.facts, clip) });
    const followed = await operator.follow({ attemptId: ordered.attempt.attemptId });
    expect(followed).toMatchObject({ kind: 'published', revision: 1 });
    if (followed.kind !== 'published') return;
    const reelId = followed.assetId;

    const person = await seedPerson(db);
    const withScope = makeWithPersonalScope(db, { lockTimeoutMs: 5000 });
    const found = await withScope(person.authority, async (scope) => ({
      candidates: await readDiscoveryCandidates(scope, {
        languages: ['en'],
        formats: ['reel', 'scroll'],
        capabilities,
        topicIds: [recipe.topicId],
        limit: 100,
      }),
      reel: await readExactEncounter(scope, { assetId: reelId, assetRevision: 1, capabilities }),
      scroll: await readExactEncounter(scope, { assetId: recipe.assetId, assetRevision: 1, capabilities }),
      topics: await readEncounterTopics(scope, { assetId: reelId, assetRevision: 1 }),
    }));
    expect(found.kind).toBe('entered');
    if (found.kind !== 'entered') return;
    const byAsset = new Map(found.value.candidates.map((candidate) => [candidate.assetId, candidate]));
    // The Reel is offered for its planet, and the format switch finds the Scroll (and the other way round).
    expect(byAsset.get(reelId)).toMatchObject({
      kind: 'reel',
      explanationUnitId: recipe.explanationUnitId,
      topics: [{ topicId: recipe.topicId, role: 'primary', weight: 1 }],
      siblings: [{ assetId: recipe.assetId, assetRevision: 1, kind: 'scroll' }],
      metadata: { title: 'How a twin becomes a film', language: 'en' },
    });
    expect(found.value.reel).toMatchObject({ siblings: [{ assetId: recipe.assetId, kind: 'scroll' }] });
    expect(found.value.scroll).toMatchObject({
      explanationUnitId: recipe.explanationUnitId,
      siblings: [{ assetId: reelId, assetRevision: 1, kind: 'reel' }],
    });
    expect(found.value.topics).toEqual([{ topicId: recipe.topicId, role: 'primary', weight: 1 }]);
    // A client that cannot play Reels is not offered the Reel.
    const textOnly = await withScope(person.authority, (scope) =>
      readDiscoveryCandidates(scope, {
        languages: ['en'],
        formats: ['reel', 'scroll'],
        capabilities: textCapabilities,
        limit: 100,
      }),
    );
    expect(textOnly.kind === 'entered' && textOnly.value.some((candidate) => candidate.assetId === reelId)).toBe(false);
  });
});
