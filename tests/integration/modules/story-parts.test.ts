/**
 * The Parts of a series (#1126, D-528) on real PostgreSQL with labelled CI fixtures: a Reel has the Parts of the Scroll it was made from
 * (#1107), and an offer that was stored with the covers of the other Parts still opens (D-537).
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { admitLibraryContinuityUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import type { NavigationOutcome } from '@knowscroll/contracts';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import type { FixturePerson } from '../support/fixtures.js';
import { recordingPerson } from '../support/recording-person.js';
import { capabilitiesOf } from '../support/capabilities.js';
import { scrollUseCases } from '../support/scroll.js';
import { storyClient } from '../support/capabilities.js';
import { storeStory, type StoredStory } from '../support/story.js';
import { seedReel } from '../support/thread-fixtures.js';

type Cases = Awaited<ReturnType<typeof scrollUseCases>>;
type Ready = Extract<NavigationOutcome, { status: 'ready' }>;
const SERIES = ['tides', 'tides-spring-neap', 'tides-coasts'] as const satisfies readonly RecipeKey[];
const watcher = capabilitiesOf(...storyClient.documentSchemas, 'reel-document.v1');

describe('the Parts of a series (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let c: Cases;
  let parts: readonly StoredStory[];

  beforeAll(async () => {
    database = await createTestDatabase<Database>('story_parts');
    c = await scrollUseCases(database, { recording: true });
    const stored: StoredStory[] = [];
    for (const key of SERIES)
      stored.push(
        await storeStory(database.db, {
          assetId: RECIPES[key].assetId,
          unit: RECIPES[key].explanationUnitId,
          topicId: RECIPES[key].topicId,
          parts: { title: `Part told by ${key}` },
        }),
      );
    parts = stored;
    await admitLibraryContinuityUseCase(database.db)({ dryRun: false });
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  const ready = (result: Awaited<ReturnType<Cases['navigate']>>): Ready => {
    if (result.kind !== 'accepted' || result.outcome.status !== 'ready')
      throw new Error(`CI fixture expected ready, got ${JSON.stringify(result)}`);
    return result.outcome;
  };
  const refOf = (story: StoredStory) => ({ assetId: story.assetId, assetRevision: story.revision });
  /** A session standing before the cover of one exact Scroll, which nobody opened. */
  const before = async (
    person: FixturePerson,
    story: { assetId: string; assetRevision: number },
    client = storyClient,
  ) =>
    ready(
      await c.navigate(person.authority, {
        commandId: randomUUID(),
        target: { kind: 'return' as const, ...story },
        capabilities: client,
      }),
    );
  const activate = (person: FixturePerson, hand: Ready) =>
    c.activateOffer(person.authority, {
      commandId: randomUUID(),
      target: {
        kind: 'offer' as const,
        sessionId: hand.sessionId,
        offerId: hand.offer.offerId,
        expectedIntentRevision: hand.intentRevision,
      },
    });
  it('are opened from an offer that was stored while its cover still held them', async () => {
    const person = await recordingPerson(database);
    const hand = await before(person, refOf(parts[0]!));
    await database.db.transaction().execute(async (tx) => {
      // A stored offer is never rewritten, so its guard is off for this one row of the past.
      await sql`set local session_replication_role = replica`.execute(tx);
      await sql`update experience.offers set descriptor = jsonb_set(descriptor, '{cover,parts}', '{"part":1,"total":3,"others":[]}')
        where universe_id = ${person.universeId}::uuid and id = ${hand.offer.offerId}::uuid`.execute(tx);
    });
    expect(await activate(person, hand)).toMatchObject({ kind: 'accepted', outcome: refOf(parts[0]!) });
  });

  it('are the Parts of a Reel too: the Reel of the next Part, or its Scroll while it has none', async () => {
    const first = await seedReel(database.db, { title: 'Reel of Part 1' });
    const second = await seedReel(database.db, { title: 'Reel of Part 2' });
    for (const [reel, story] of [
      [first, parts[0]!],
      [second, parts[1]!],
    ] as const)
      await sql`update content.asset_revisions set explanation_unit_id = ${story.unit} where asset_id = ${reel.assetId}::uuid`.execute(
        database.db,
      );
    const person = await recordingPerson(database);
    const hand = await before(person, { assetId: second.assetId, assetRevision: 1 }, watcher);
    const activated = await activate(person, hand);
    if (activated.kind !== 'accepted') throw new Error('CI fixture expected an activation');
    const context = await c.readContext(person.authority, activated.outcome.exposureId);
    expect(context).toMatchObject({
      kind: 'read',
      context: {
        series: { part: 2, total: 3 },
        continuations: {
          seriesPrevious: { status: 'ready', target: { assetId: first.assetId }, metadata: { kind: 'reel' } },
          seriesNext: { status: 'ready', target: refOf(parts[2]!), metadata: { kind: 'scroll' } },
        },
      },
    });
    const back = ready(
      await c.navigate(person.authority, {
        commandId: randomUUID(),
        sessionId: hand.sessionId,
        expectedIntentRevision: hand.intentRevision,
        from: { offerId: hand.offer.offerId, exposureId: activated.outcome.exposureId },
        intent: { mode: 'series', direction: 'previous' },
      }),
    );
    expect(back.offer).toMatchObject({ assetId: first.assetId, relation: { kind: 'series_step', part: 1 } });
    // The Scrolls lead to Scrolls, as before.
    const scroll = await before(person, refOf(parts[0]!), watcher);
    const read = await activate(person, scroll);
    if (read.kind !== 'accepted') throw new Error('CI fixture expected an activation');
    expect(await c.readContext(person.authority, read.outcome.exposureId)).toMatchObject({
      context: { continuations: { seriesNext: { target: refOf(parts[1]!) } } },
    });
  });
});
