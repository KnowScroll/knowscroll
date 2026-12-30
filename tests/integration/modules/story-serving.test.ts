/**
 * Serving a `scroll-document.v4` (#1124, D-526) and leading an old paragraph to the new one (D-527), on real PostgreSQL with labelled CI fixtures:
 * who is given one, what its cover holds, what every place that names a paragraph does with it, and what is left of the Scroll it replaced.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  lockKeepPositionTarget,
  makeReadLibraryPassages,
  readDiscoveryCandidates,
  readExactEncounter,
  readScrollAskFacts,
  readScrollQuickAnswerFacts,
  resolveSnippetAnchor,
  validateSnippetAnchor,
} from '@knowscroll/backend/modules/content/nest-providers';
import { ExposureDocumentResponseSchema, type EncounterOffer } from '@knowscroll/contracts';
import { coverOf, momentAnchorOf, readingMinutesOf, readScroll } from '@knowscroll/scroll-model';
import { storyEvidence } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { reportCases } from '../support/feedback.js';
import { seedPerson } from '../support/fixtures.js';
import { recordingPerson } from '../support/recording-person.js';
import { scrollUseCases } from '../support/scroll.js';
import { capabilitiesOf, storyClient } from '../support/capabilities.js';
import { storeOldRow } from '../support/stored-old-row.js';
import { storeStory, type StoredStory } from '../support/story.js';

type Cases = Awaited<ReturnType<typeof scrollUseCases>>;

const RETOLD = 'Every January Earth stands nearest the Sun, about 147.1 million kilometres away.';

/** It reads the format of today and does not say how new the pictures may be, so it is given none. */
const { catalogue: _, ...silentClient } = storyClient;
/** An installed app from before `scroll-document.v4`. */
const olderClient = capabilitiesOf('scroll-document.v1', 'scroll-document.v2', 'scroll-document.v3');
/** What two beats of the old Scroll said: the first is told again from the same passage, the second by nobody. */
const OLD_WORDS = {
  b2: 'Every January the Earth passes nearest the Sun, 147.1 million kilometres from it.',
  b9: 'The ice road over Lake Baikal carries lorries in winter.',
} as const;

describe('a scroll-document.v4 as the server gives it (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let c: Cases;
  /** A story that replaced nothing. */
  let story: StoredStory;
  /** A stored Scroll of an old format and the story that replaced it: `p4` tells what the beat `b2` told, from the same passage, and nothing tells `b9`. */
  let old: { readonly assetId: string; readonly revision: number };
  let retold: StoredStory;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('story_serving');
    c = await scrollUseCases(database, { recording: true });
    story = await storeStory(database.db, { topicId: 'earth.seasons' });
    old = await storeOldRow(database.db, {
      unit: 'ci-old-seasons',
      document: {
        schemaVersion: 'scroll-document.v3',
        title: 'Why it is cold in January',
        sections: [{ id: 's1', beats: Object.entries(OLD_WORDS).map(([id, text]) => ({ id, kind: 'plain', text })) }],
      },
      provenance: {
        claims: [{ claimId: 'c1', statement: OLD_WORDS.b2, quote: OLD_WORDS.b2, sourceId: 's' }],
        citations: [{ partId: 'b2', claimIds: ['c1'] }],
      },
    });
    const paragraphs = story.document.paragraphs.map((paragraph) =>
      paragraph.id === 'p4' ? { kind: 'told' as const, id: 'p4', text: RETOLD, strong: [] } : paragraph,
    );
    const evidence = storyEvidence(paragraphs);
    retold = await storeStory(database.db, {
      replaces: { assetId: old.assetId, revision: 1, unit: 'ci-old-seasons' },
      parts: { paragraphs },
      evidence: {
        ...evidence,
        claims: evidence.claims.map((claim) =>
          claim.claimId === 'claim-p4' ? { ...claim, quote: OLD_WORDS.b2 } : claim,
        ),
      },
    });
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  const withScope = () => makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 });
  async function inScope<T>(run: (scope: Parameters<Parameters<ReturnType<typeof withScope>>[1]>[0]) => Promise<T>) {
    const person = await recordingPerson(database);
    const entered = await withScope()(person.authority, run);
    if (entered.kind !== 'entered') throw new Error('CI scope refused');
    return entered.value;
  }
  const offered = async (capabilities: typeof storyClient | typeof silentClient) =>
    new Map(
      (
        await inScope((scope) =>
          readDiscoveryCandidates(scope, { languages: ['en'], formats: ['scroll'], capabilities, limit: 100 }),
        )
      ).map((entry) => [entry.assetId, entry.assetRevision]),
    );
  const now = () => ({ assetId: retold.assetId, assetRevision: retold.revision });
  const before = () => ({ assetId: old.assetId, assetRevision: 1 });
  const sharedBeat = (id: keyof typeof OLD_WORDS) => ({
    ...momentAnchorOf({ stopId: id, quote: OLD_WORDS[id] }),
    quote: OLD_WORDS[id],
  });

  describe('who is given one', () => {
    it('serves the document whole to an app that declares it, and the wire contract accepts it', async () => {
      const rendition = await c.renderScroll({ assetId: story.assetId, revision: 1, capabilities: storyClient });
      if (rendition.kind !== 'rendition') throw new Error('CI expected a rendition');
      expect(rendition.document).toEqual(story.document);
      const wire = ExposureDocumentResponseSchema.parse({
        exposureId: randomUUID(),
        assetId: story.assetId,
        assetRevision: 1,
        document: JSON.parse(JSON.stringify(rendition.document)) as unknown,
        degradedEssential: [],
      });
      expect(readScroll(wire.document).kind).toBe('valid');
      expect(JSON.stringify(rendition.document)).not.toContain('claim');
    });

    it('never gives an older app one, and gives it nothing in its place', async () => {
      expect(await offered(storyClient)).toEqual(
        new Map([
          [story.assetId, 1],
          [retold.assetId, 2],
        ]),
      );
      for (const capabilities of [olderClient, silentClient]) {
        expect(await offered(capabilities)).toEqual(new Map());
        expect(await c.renderScroll({ assetId: story.assetId, revision: 1, capabilities })).toEqual({
          kind: 'cannot_render',
          reason: 'unsupported_document',
        });
      }
    });
  });

  it('retires the older Scroll of its asset, for every app', async () => {
    for (const capabilities of [storyClient, olderClient]) {
      expect(await inScope((scope) => readExactEncounter(scope, { ...before(), capabilities }))).toBeUndefined();
      expect(await c.renderScroll({ assetId: old.assetId, revision: 1, capabilities })).toEqual({ kind: 'not_found' });
    }
  });

  it('gives its cover the first stage, the minutes counted from its words and the number of its paragraphs', async () => {
    const person = await recordingPerson(database);
    const result = await c.navigate(person.authority, {
      commandId: randomUUID(),
      target: { kind: 'discover' as const },
      capabilities: storyClient,
    });
    if (result.kind !== 'accepted' || result.outcome.status !== 'ready') throw new Error('CI fixture expected ready');
    const offers: EncounterOffer[] = [result.outcome.offer, ...result.outcome.bufferedOffers];
    expect(offers.find((offer) => offer.assetId === story.assetId)?.cover).toEqual({
      version: 'offer-cover.v3',
      readingMinutes: readingMinutesOf(story.document),
      paragraphs: story.document.paragraphs.length,
      picture: coverOf(story.document),
    });
  });

  describe('a paragraph as a place', () => {
    const ref = () => ({ assetId: story.assetId, assetRevision: 1 });

    it('gives Ask its words and the questions the Scroll invites, and a Quick answer only what was read so far', async () => {
      const at = 3;
      const paragraph = story.document.paragraphs[at]!;
      expect(await inScope((scope) => readScrollAskFacts(scope, ref(), paragraph.id))).toEqual({
        title: story.document.title,
        stopText: paragraph.text,
        suggestions: story.document.questions,
      });
      expect(await inScope((scope) => readScrollAskFacts(scope, ref(), 'no-such'))).toBeUndefined();
      const quick = await inScope((scope) => readScrollQuickAnswerFacts(scope, ref(), paragraph.id));
      expect(quick?.passages).toEqual(
        story.document.paragraphs.slice(0, at + 1).map(({ id, text }) => ({ stopId: id, text })),
      );
    });

    it('can be shared whole and never in part', async () => {
      const paragraph = story.document.paragraphs[1]!;
      const anchor = momentAnchorOf({ stopId: paragraph.id, quote: paragraph.text });
      expect(await inScope((scope) => validateSnippetAnchor(scope, ref(), anchor))).toEqual({
        status: 'valid',
        anchor: { ...anchor, quote: paragraph.text },
      });
      expect(await inScope((scope) => validateSnippetAnchor(scope, ref(), { ...anchor, end: anchor.end - 1 }))).toEqual(
        { status: 'invalid' },
      );
    });

    it('is named in a report, which keeps it with the exact revision that was read', async () => {
      const anchor = { kind: 'scroll' as const, blockId: story.document.paragraphs[1]!.id };
      const person = await seedPerson(database.db);
      const reported = await reportCases(database.db).reportContentError(person.authority, {
        commandId: randomUUID(),
        target: ref(),
        category: 'wrong',
        anchor,
      });
      expect(reported.kind).toBe('received');
      const kept = await database.db
        .selectFrom('feedback.reports')
        .select(['asset_id', 'asset_revision', 'anchor'])
        .where('reporter_account_id', '=', person.accountId)
        .execute();
      expect(kept).toEqual([{ asset_id: story.assetId, asset_revision: 1, anchor }]);
    });

    it('is what a room reads from a planet’s Scrolls', async () => {
      const found = await makeReadLibraryPassages(database.db)({ kind: 'planet', id: 'earth.seasons' }, 100);
      expect(found.find((entry) => entry.assetId === story.assetId)?.blocks).toEqual(
        story.document.paragraphs.map(({ id, text }) => ({ blockId: id, text })),
      );
    });
  });

  describe('what pointed at the Scroll it replaced', () => {
    it('sends the old ids with the document: the paragraph that tells the same thing now, or none', async () => {
      const rendition = await c.renderScroll({ assetId: retold.assetId, revision: 2, capabilities: storyClient });
      if (rendition.kind !== 'rendition') throw new Error('CI expected a rendition');
      expect(rendition.earlierParts).toContainEqual({ partId: 'b2', paragraphId: 'p4' });
      expect(rendition.earlierParts).toContainEqual({ partId: 'b9', paragraphId: null });
      const fresh = await c.renderScroll({ assetId: story.assetId, revision: 1, capabilities: storyClient });
      expect(fresh.kind === 'rendition' && (fresh.earlierParts ?? [])).toEqual([]);
    });

    it('opens a shared moment at the paragraph that tells it now, and says it is told another way', async () => {
      const stored = sharedBeat('b2');
      expect(await inScope((scope) => resolveSnippetAnchor(scope, before(), stored))).toEqual({
        status: 'ready',
        content: { kind: 'scroll', ...now() },
        anchor: { kind: 'scroll_passage', blockId: 'p4', start: 0, end: RETOLD.length },
        mapped: true,
      });
    });

    it('says a moment nothing tells any more has changed, and where the Scroll is', async () => {
      const stored = sharedBeat('b9');
      expect(await inScope((scope) => resolveSnippetAnchor(scope, before(), stored))).toEqual({
        status: 'changed',
        current: { kind: 'scroll', ...now() },
      });
    });

    it('asks about the paragraph as it is told now when the page is still open on the old one', async () => {
      expect(await inScope((scope) => readScrollAskFacts(scope, before(), 'b2'))).toMatchObject({ stopText: RETOLD });
      expect(await inScope((scope) => readScrollAskFacts(scope, before(), 'b9'))).toBeUndefined();
      expect(await inScope((scope) => readScrollQuickAnswerFacts(scope, before(), 'b9'))).toBeUndefined();
    });

    it('knows for a kept place which old paragraph is told where', async () => {
      const target = await inScope((scope) => {
        const { actor, universeId, privacyEpoch } = scope.authority;
        if (actor.kind !== 'account') throw new Error('CI expected an account');
        return lockKeepPositionTarget(scope, { accountId: actor.accountId, universeId, privacyEpoch }, before());
      });
      expect(target).toMatchObject({ earlierPlaces: { b2: 'p4', b9: null } });
    });
  });
});
