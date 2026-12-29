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
  makeReviewGate,
  readDiscoveryCandidates,
  readExactEncounter,
  readScrollAskFacts,
  readScrollPlayFacts,
  readScrollQuickAnswerFacts,
  resolveSnippetAnchor,
  validateSnippetAnchor,
} from '@knowscroll/backend/modules/content/nest-providers';
import { ExposureDocumentResponseSchema, type EncounterOffer } from '@knowscroll/contracts';
import {
  beatsOfV3,
  coverOf,
  momentAnchorOf,
  momentOfBeat,
  readingMinutesOf,
  readScroll,
} from '@knowscroll/scroll-model';
import { storyEvidence } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { reportCases } from '../support/feedback.js';
import { seedPerson } from '../support/fixtures.js';
import { holdV3, type HeldV3 } from '../support/held-v3.js';
import { recordingPerson } from '../support/recording-person.js';
import { scrollUseCases } from '../support/scroll.js';
import { seedDocumentV2, v3Client } from '../support/scroll-v3.js';
import { storyClient } from '../support/capabilities.js';
import { storeStory, type StoredStory } from '../support/story.js';

type Cases = Awaited<ReturnType<typeof scrollUseCases>>;

const RETOLD = 'Every January Earth stands nearest the Sun, about 147.1 million kilometres away.';

describe('a scroll-document.v4 as the server gives it (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let c: Cases;
  /** A story that replaced nothing. */
  let story: StoredStory;
  /** A document v3 and the story that replaced it: `p4` tells what the beat `b2` told, from the same passage, and nothing tells `b9`. */
  let old: HeldV3;
  let retold: StoredStory;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('story_serving');
    c = await scrollUseCases(database, { recording: true });
    story = await storeStory(database.db, { topicId: 'earth.seasons' });
    old = await holdV3(database.db, 'seasons');
    const gate = makeReviewGate(database.db);
    expect(await gate.release({ assetId: old.assetId, revision: 1, decidedBy: 'cli:ci' })).toMatchObject({
      kind: 'released',
    });
    const paragraphs = story.document.paragraphs.map((paragraph) =>
      paragraph.id === 'p4' ? { kind: 'told' as const, id: 'p4', text: RETOLD, strong: [] } : paragraph,
    );
    const evidence = storyEvidence(paragraphs);
    const passage = beatsOfV3(old.document).find((beat) => beat.id === 'b2')!.text;
    retold = await storeStory(database.db, {
      replaces: { assetId: old.assetId, revision: 1, unit: await unitOf(old.assetId) },
      parts: { paragraphs },
      evidence: {
        ...evidence,
        claims: evidence.claims.map((claim) => (claim.claimId === 'claim-p4' ? { ...claim, quote: passage } : claim)),
      },
    });
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  const unitOf = async (assetId: string) =>
    (
      await database.db
        .selectFrom('content.asset_revisions')
        .select('explanation_unit_id')
        .where('asset_id', '=', assetId)
        .executeTakeFirstOrThrow()
    ).explanation_unit_id;
  const withScope = () => makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 });
  async function inScope<T>(run: (scope: Parameters<Parameters<ReturnType<typeof withScope>>[1]>[0]) => Promise<T>) {
    const person = await recordingPerson(database);
    const entered = await withScope()(person.authority, run);
    if (entered.kind !== 'entered') throw new Error('CI scope refused');
    return entered.value;
  }
  const offered = async (capabilities: typeof storyClient) =>
    new Map(
      (
        await inScope((scope) =>
          readDiscoveryCandidates(scope, { languages: ['en'], formats: ['scroll'], capabilities, limit: 100 }),
        )
      ).map((entry) => [entry.assetId, entry.assetRevision]),
    );
  const now = () => ({ assetId: retold.assetId, assetRevision: retold.revision });
  const before = () => ({ assetId: old.assetId, assetRevision: 1 });
  const anchorOfBeat = (id: string) => momentAnchorOf(momentOfBeat(old.document, id)!);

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
      expect(await offered(v3Client)).toEqual(new Map());
      expect(await c.renderScroll({ assetId: story.assetId, revision: 1, capabilities: v3Client })).toEqual({
        kind: 'cannot_render',
        reason: 'unsupported_document',
      });
    });
  });

  it('retires the v2 and the v3 of its asset, for every app', async () => {
    const first = await seedDocumentV2(database.db, 'scale-chart-blocks-ci');
    await storeStory(database.db, { replaces: { assetId: first.assetId, revision: 1, unit: 'ci-retire-v2' } });
    for (const ref of [before(), { assetId: first.assetId, assetRevision: 1 }])
      for (const capabilities of [storyClient, v3Client]) {
        expect(await inScope((scope) => readExactEncounter(scope, { ...ref, capabilities }))).toBeUndefined();
        expect(await c.renderScroll({ assetId: ref.assetId, revision: 1, capabilities })).toEqual({
          kind: 'not_found',
        });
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
      expect(quick).not.toHaveProperty('anchorSimple');
      expect(await inScope((scope) => readScrollPlayFacts(scope, story.assetId, 1))).toBeUndefined();
    });

    it('can be shared whole and never in part, and be named in a report', async () => {
      const paragraph = story.document.paragraphs[1]!;
      const anchor = momentAnchorOf({ stopId: paragraph.id, quote: paragraph.text });
      expect(await inScope((scope) => validateSnippetAnchor(scope, ref(), anchor))).toEqual({
        status: 'valid',
        anchor: { ...anchor, quote: paragraph.text },
      });
      expect(await inScope((scope) => validateSnippetAnchor(scope, ref(), { ...anchor, end: anchor.end - 1 }))).toEqual(
        { status: 'invalid' },
      );
      const person = await seedPerson(database.db);
      const reported = await reportCases(database.db).reportContentError(person.authority, {
        commandId: randomUUID(),
        target: ref(),
        category: 'wrong',
        anchor: { kind: 'scroll', blockId: paragraph.id },
      });
      expect(reported.kind).toBe('received');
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
      const stored = { ...anchorOfBeat('b2'), quote: momentOfBeat(old.document, 'b2')!.quote };
      expect(await inScope((scope) => resolveSnippetAnchor(scope, before(), stored))).toEqual({
        status: 'ready',
        content: { kind: 'scroll', ...now() },
        anchor: { kind: 'scroll_passage', blockId: 'p4', start: 0, end: RETOLD.length },
        mapped: true,
        settingsReset: false,
      });
    });

    it('says a moment nothing tells any more has changed, and where the Scroll is', async () => {
      const stored = { ...anchorOfBeat('b9'), quote: momentOfBeat(old.document, 'b9')!.quote };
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
