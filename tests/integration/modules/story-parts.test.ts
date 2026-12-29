/**
 * Turning to another Part of a series (#1126, D-528) on real PostgreSQL with labelled CI fixtures: the Part that is asked for from the cover of
 * another is opened as itself, and a Reel has the Parts of the Scroll it was made from (#1107).
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { admitLibraryContinuityUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import type { NavigationOutcome, OpenPartRequest } from '@knowscroll/contracts';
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
  let alone: StoredStory;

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
    alone = await storeStory(database.db, { topicId: 'space.stars' });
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
  const turnTo = (hand: Ready, story: { assetId: string; assetRevision: number }): OpenPartRequest => ({
    commandId: randomUUID(),
    target: { kind: 'part', offerId: hand.offer.offerId, ...story },
    session: { sessionId: hand.sessionId, expectedIntentRevision: hand.intentRevision },
    capabilities: storyClient,
  });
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
  /** What is stored as opened, by the asset each activated offer was for. */
  const openedBy = async (person: FixturePerson) => {
    const { rows } = await sql<{ asset_id: string }>`select o.asset_id from experience.offer_activations a
      join experience.offers o on o.universe_id = a.universe_id and o.id = a.offer_id
      where a.universe_id = ${person.universeId}::uuid`.execute(database.db);
    return rows.map((row) => row.asset_id);
  };

  it('are opened as themselves: the Part turned to is met, and the one that was offered is only a cover that was seen', async () => {
    const person = await recordingPerson(database);
    const hand = await before(person, refOf(parts[0]!));
    const turned = ready(
      await c.navigate(person.authority, {
        ...turnTo(hand, refOf(parts[2]!)),
        passes: [{ offerId: hand.offer.offerId, onScreen: '1_5s_to_5s', way: 'left' }],
      }),
    );
    expect(turned.offer).toMatchObject({
      ...refOf(parts[2]!),
      relation: { kind: 'series_step', seriesId: 'library.earth.tides', part: 3 },
    });
    expect(await openedBy(person)).toEqual([]);
    expect(await activate(person, turned)).toMatchObject({ kind: 'accepted', outcome: refOf(parts[2]!) });
    expect(await openedBy(person)).toEqual([parts[2]!.assetId]);
    const { rows } = await sql<{ asset_id: string; outcome: string }>`select asset_id, outcome
      from experience.cover_outcomes where universe_id = ${person.universeId}::uuid`.execute(database.db);
    expect(rows).toEqual([{ asset_id: parts[0]!.assetId, outcome: 'passed' }]);
    // The decision keeps what the person turned from.
    const decision = await sql<{ payload: { input: unknown } }>`select payload
      from composer.decisions where id = ${turned.decisionId}::uuid`.execute(database.db);
    expect(decision.rows[0]?.payload.input).toMatchObject({
      source: refOf(parts[0]!),
      intent: { exactTarget: refOf(parts[2]!) },
    });
  });

  it('can be opened from an offer that was stored while its cover still held them', async () => {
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

  it('are the only thing that can be opened this way, from a cover that is still in front of the person', async () => {
    const person = await recordingPerson(database);
    const stranger = await recordingPerson(database);
    const hand = await before(person, refOf(parts[0]!));
    const refused = { kind: 'refused', code: 'OFFER_UNAVAILABLE' };
    expect(await c.navigate(person.authority, turnTo(hand, refOf(alone)))).toEqual(refused);
    expect(await c.navigate(person.authority, turnTo(hand, refOf(parts[0]!)))).toEqual(refused);
    expect(await c.navigate(person.authority, turnTo(hand, { ...refOf(parts[1]!), assetRevision: 9 }))).toEqual(
      refused,
    );
    expect((await c.navigate(stranger.authority, turnTo(hand, refOf(parts[1]!)))).kind).toBe('refused');
    await activate(person, hand);
    expect(await c.navigate(person.authority, turnTo(hand, refOf(parts[1]!)))).toEqual(refused);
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
