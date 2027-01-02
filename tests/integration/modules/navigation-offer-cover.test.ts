import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { EncounterOffer, NavigationOutcome } from '@knowscroll/contracts';
import { coverOf, readingMinutesOf } from '@knowscroll/scroll-model';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { recordingPerson } from '../support/recording-person.js';
import { scrollUseCases } from '../support/scroll.js';
import { seedReel } from '../support/thread-fixtures.js';
import { capabilitiesOf } from '../support/capabilities.js';
import { startsWithHeavySketch, storeStory, type StoredStory } from '../support/story.js';

type Cases = Awaited<ReturnType<typeof scrollUseCases>>;
type Ready = Extract<NavigationOutcome, { status: 'ready' }>;

const SCROLL = 'scroll-document.v4';
const REEL = 'reel-document.v1';
/** The one thing the clients below differ in. */
const COVER = 'offer-cover.v3';

function ready(result: Awaited<ReturnType<Cases['navigate']>>): Ready {
  if (result.kind !== 'accepted' || result.outcome.status !== 'ready') throw new Error('CI fixture expected ready');
  return result.outcome;
}
const offersOf = (outcome: Ready): EncounterOffer[] => [outcome.offer, ...outcome.bufferedOffers];
const activation = (o: Ready) => ({
  commandId: randomUUID(),
  target: {
    kind: 'offer' as const,
    sessionId: o.sessionId,
    offerId: o.offer.offerId,
    expectedIntentRevision: o.intentRevision,
  },
});

describe('offer covers on Scroll offers (real PostgreSQL CI fixtures)', () => {
  let database: TestDatabase<Database>, c: Cases;
  let stories: StoredStory[];
  let reelId: string;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('navigation_offer_cover');
    c = await scrollUseCases(database, { recording: true });
    stories = [];
    // The first picture of the second is as large as the largest that a model has drawn.
    for (let i = 0; i < 3; i += 1)
      stories.push(await storeStory(database.db, i === 1 ? { parts: startsWithHeavySketch() } : {}));
    reelId = (await seedReel(database.db)).assetId;
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  const open = async (schemas: string[], commandId = randomUUID()) => {
    const person = await recordingPerson(database);
    const command = { commandId, target: { kind: 'discover' as const }, capabilities: capabilitiesOf(...schemas) };
    return { person, command, outcome: ready(await c.navigate(person.authority, command)) };
  };

  it('gives every Scroll offer of a declaring session its cover, read from the offered revision', async () => {
    const { outcome } = await open([SCROLL, COVER]);
    const offers = offersOf(outcome);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      const { document } = stories.find((story) => story.assetId === offer.assetId)!;
      expect(offer.cover).toEqual({
        version: COVER,
        readingMinutes: readingMinutesOf(document),
        paragraphs: document.paragraphs.length,
        picture: coverOf(document),
      });
    }
  });

  it('covers a Scroll whose first picture is larger than an offer may be stored with, now and when asked again', async () => {
    const heavy = stories[1]!;
    const picture = coverOf(heavy.document);
    expect(JSON.stringify(picture).length).toBeGreaterThan(32_768);
    const { person, command, outcome } = await open([SCROLL, COVER]);
    const offer = offersOf(outcome).find(({ assetId }) => assetId === heavy.assetId);
    expect(offer?.cover?.picture).toEqual(picture);
    const again = ready(await c.navigate(person.authority, command));
    expect(offersOf(again)).toEqual(offersOf(outcome));
  });

  it('sends no cover key at all to a session that did not declare it, whatever the format', async () => {
    const outcomes = [await open([SCROLL]), await open([REEL])];
    for (const { outcome } of outcomes) {
      expect(offersOf(outcome).length).toBeGreaterThan(0);
      for (const offer of offersOf(outcome)) expect(Object.hasOwn(offer, 'cover')).toBe(false);
      expect(JSON.stringify(outcome)).not.toContain('offer-cover');
    }
  });

  it('never gives a Reel a cover, even in a declaring session', async () => {
    const { outcome } = await open([REEL, COVER]);
    const offers = offersOf(outcome);
    expect(offers.map((offer) => offer.assetId)).toContain(reelId);
    for (const offer of offers) {
      expect(offer.metadata.kind).toBe('reel');
      expect(Object.hasOwn(offer, 'cover')).toBe(false);
    }
  });

  it('replays the same open with the stored offers and their covers, byte for byte', async () => {
    const { person, command, outcome } = await open([SCROLL, COVER]);
    expect(outcome.offer.cover).toBeDefined();
    const again = ready(await c.navigate(person.authority, command));
    expect(again.replayed).toBe(true);
    expect(again.offer).toEqual(outcome.offer);
    expect(again.bufferedOffers).toEqual(outcome.bufferedOffers);
    expect(JSON.stringify(offersOf(again))).toBe(JSON.stringify(offersOf(outcome)));
    // The row says that there was a cover, and leaves the picture to the Scroll, which never changes.
    const row = await database.db
      .selectFrom('experience.offers')
      .selectAll()
      .where('universe_id', '=', person.universeId)
      .where('id', '=', outcome.offer.offerId)
      .executeTakeFirstOrThrow();
    expect(row.descriptor).toMatchObject({ cover: { version: COVER } });
    expect(JSON.stringify(row)).not.toContain('"picture"');
  });

  it.each([
    ['with its picture, as before D-539', COVER, true],
    ['in a format of the past', 'offer-cover.v2', false],
  ])('still answers for an offer whose cover was stored %s', async (_name, version, covered) => {
    const { person, command, outcome } = await open([SCROLL, COVER]);
    await sql`alter table experience.offers disable trigger user`.execute(database.db);
    await sql`update experience.offers set descriptor=jsonb_set(descriptor,'{cover}',${JSON.stringify({ ...outcome.offer.cover, picture: 'old', version })}::jsonb)
      where universe_id=${person.universeId}::uuid and id=${outcome.offer.offerId}::uuid`.execute(database.db);
    await sql`alter table experience.offers enable trigger user`.execute(database.db);
    const again = ready(await c.navigate(person.authority, command));
    expect(again.offer.cover).toEqual(covered ? outcome.offer.cover : undefined);
  });

  it('never writes a cover into the Composer decision it was offered from', async () => {
    const { outcome } = await open([SCROLL, COVER]);
    expect(offersOf(outcome).every((offer) => offer.cover !== undefined)).toBe(true);
    // The decision is ranked data and is read again by buffers and replays: the cover belongs to the offer alone.
    const stored = await sql<{ text: string }>`select payload::text as text from composer.decisions
      where id = ${outcome.decisionId}::uuid`.execute(database.db);
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.text).not.toContain('"cover"');
    expect(stored.rows[0]?.text).not.toContain('offer-cover');
  });

  it.each([
    ['declares the cover', [SCROLL, COVER], true],
    ['does not declare the cover', [SCROLL], false],
  ])('gives the offers of a vertical move covers only when the session %s', async (_name, schemas, covered) => {
    const { person, outcome } = await open(schemas);
    const activated = await c.activateOffer(person.authority, activation(outcome));
    if (activated.kind !== 'accepted') throw new Error('activation refused');
    const next = ready(
      await c.navigate(person.authority, {
        commandId: randomUUID(),
        sessionId: outcome.sessionId,
        expectedIntentRevision: outcome.intentRevision,
        from: { offerId: outcome.offer.offerId, exposureId: activated.outcome.exposureId },
        intent: { mode: 'vertical', direction: 'next' },
      }),
    );
    const offers = offersOf(next);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(offer.metadata.kind).toBe('scroll');
      expect(Object.hasOwn(offer, 'cover')).toBe(covered);
    }
  });
});

describe('the cover and the audience of a Scroll made for a thread (real PostgreSQL CI fixtures)', () => {
  let database: TestDatabase<Database>, c: Cases;
  let ordered: string, open: string;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('navigation_offer_cover_audience');
    // No test names an audience, so nobody who opens here is in the thread the Scroll was made for.
    c = await scrollUseCases(database, { recording: true });
    ordered = (await storeStory(database.db)).assetId;
    open = (await storeStory(database.db)).assetId;
    await sql`insert into content.made_to_order_scrolls (recipe, asset_id, explanation_unit_id, mode, brief, pages, kicker, framing)
      values (${'order-' + randomUUID().replaceAll('-', '')}, ${ordered}::uuid, 'ci-order-unit', 'what_if', 'A CI brief.',
        array['https://example.test/ci'], 'What if', '{}'::jsonb)`.execute(database.db);
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  it.each([
    ['declares the cover', [SCROLL, COVER]],
    ['does not declare the cover', [SCROLL]],
  ])('never offers it to a caller outside its audience, whether the session %s', async (_name, schemas) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const person = await recordingPerson(database);
      const result = await c.navigate(person.authority, {
        commandId: randomUUID(),
        target: { kind: 'discover' as const },
        capabilities: capabilitiesOf(...schemas),
      });
      const offers = offersOf(ready(result));
      // The open Scroll is offered, so an empty world is not what keeps the ordered one out.
      expect(offers.map((offer) => offer.assetId)).toEqual([open]);
    }
  });
});
