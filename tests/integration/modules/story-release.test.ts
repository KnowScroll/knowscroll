/**
 * Releasing a `scroll-document.v4` at the review gate (D-526, D-528) and what it does to what people have met (D-529), on real PostgreSQL with
 * labelled CI fixtures. The first half is the trap this closes: Next, Previous and Related join exact revisions, so a released Scroll led nowhere
 * until an operator ran two commands.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { admitLibraryContinuityUseCase, makeReviewGate } from '@knowscroll/backend/modules/content/nest-providers';
import { readMetUnitIds } from '@knowscroll/backend/modules/experience/nest-providers';
import type { EncounterOffer } from '@knowscroll/contracts';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { readRoutingHistory } from '../../../packages/backend/src/modules/experience/adapters/navigation-store.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import type { FixturePerson } from '../support/fixtures.js';
import { holdV3 } from '../support/held-v3.js';
import { recordingPerson } from '../support/recording-person.js';
import { scrollUseCases } from '../support/scroll.js';
import { storyClient } from '../support/capabilities.js';
import { storeStory, type StoredStory } from '../support/story.js';

type Cases = Awaited<ReturnType<typeof scrollUseCases>>;
type Tide = 'tides' | 'tides-spring-neap' | 'tides-coasts';

describe('releasing a scroll-document.v4 (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let c: Cases;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('story_release');
    c = await scrollUseCases(database, { recording: true });
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });
  const gate = () => makeReviewGate(database.db);
  const release = (ref: { assetId: string; revision: number }) => gate().release({ ...ref, decidedBy: 'cli:ci' });

  describe('ends whole', () => {
    let parts: Record<Tide, StoredStory>;
    beforeAll(async () => {
      const store = (key: RecipeKey) =>
        storeStory(database.db, {
          assetId: RECIPES[key].assetId,
          unit: RECIPES[key].explanationUnitId,
          topicId: RECIPES[key].topicId,
        });
      parts = {
        tides: await store('tides'),
        'tides-spring-neap': await store('tides-spring-neap'),
        'tides-coasts': await store('tides-coasts'),
      };
      await admitLibraryContinuityUseCase(database.db)({ dryRun: false });
    });

    const linksOf = async (assetId: string, revision: number) =>
      (
        await database.db
          .selectFrom('content.continuity_links')
          .select(['direction', 'target_asset_id', 'target_asset_revision'])
          .where('source_asset_id', '=', assetId)
          .where('source_asset_revision', '=', revision)
          .where('active', '=', true)
          .orderBy('direction')
          .execute()
      ).map((link) => ({ way: link.direction, to: link.target_asset_id, revision: link.target_asset_revision }));
    const covered = async (assetId: string, revision: number) =>
      (
        await database.db
          .selectFrom('content.coverage_heads')
          .select('revision')
          .where('asset_id', '=', assetId)
          .where('asset_revision', '=', revision)
          .execute()
      ).length === 1;

    it('with its coverage and its Next and Previous, to and from the revision that is served now', async () => {
      const middle = parts['tides-spring-neap'];
      const next = await storeStory(database.db, {
        replaces: middle,
        held: true,
        topicId: RECIPES['tides-spring-neap'].topicId,
      });
      // A held revision leads nowhere and covers nothing: the served one keeps its place.
      expect(await linksOf(next.assetId, 2)).toEqual([]);
      expect(await covered(next.assetId, 2)).toBe(false);

      expect(await release({ assetId: next.assetId, revision: 2 })).toMatchObject({
        kind: 'released',
        replacedRevision: 1,
      });

      expect(await covered(next.assetId, 2)).toBe(true);
      expect(await linksOf(next.assetId, 2)).toEqual([
        { way: 'next', to: parts['tides-coasts'].assetId, revision: 1 },
        { way: 'previous', to: parts.tides.assetId, revision: 1 },
      ]);
      expect(await linksOf(parts.tides.assetId, 1)).toContainEqual({ way: 'next', to: next.assetId, revision: 2 });
      expect(await linksOf(parts['tides-coasts'].assetId, 1)).toContainEqual({
        way: 'previous',
        to: next.assetId,
        revision: 2,
      });
      // The command stays, and finds nothing left to do.
      expect(await admitLibraryContinuityUseCase(database.db)({ dryRun: false })).toMatchObject({
        seriesRevisionsAdmitted: 0,
        linksAdmitted: 0,
      });
    });

    it('without a second writing when it is repeated', async () => {
      const count = async () =>
        (await database.db.selectFrom('content.continuity_links').select('id').execute()).length;
      const links = await count();
      expect(await release({ assetId: parts['tides-spring-neap'].assetId, revision: 2 })).toMatchObject({
        kind: 'already_released',
      });
      expect(await count()).toBe(links);
    });

    it('or not at all: a Scroll no recipe names, without coverage, is refused and nothing moves', async () => {
      const stray = await storeStory(database.db, { held: true });
      expect(await release(stray)).toEqual({ kind: 'refused', reason: 'coverage_missing' });
      const asset = await database.db
        .selectFrom('content.assets')
        .select('status')
        .where('id', '=', stray.assetId)
        .executeTakeFirstOrThrow();
      expect(asset.status).toBe('held');
    });
  });

  describe('what a person has met', () => {
    const inScope = async <T>(
      person: FixturePerson,
      run: Parameters<ReturnType<typeof makeWithPersonalScope>>[1] extends (scope: infer S) => unknown
        ? (scope: S) => Promise<T>
        : never,
    ): Promise<T> => {
      const entered = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, run);
      if (entered.kind !== 'entered') throw new Error('CI scope refused');
      return entered.value;
    };
    const met = async (person: FixturePerson) =>
      (await inScope(person, (scope) => readMetUnitIds(scope, { limit: 50 }))).unitIds;
    const history = (person: FixturePerson, unit: string) =>
      inScope(person, (scope) =>
        readRoutingHistory(scope, {
          evaluatedAt: new Date(Date.now() + 1_000).toISOString(),
          candidates: [{ explanationUnitId: unit, facets: [] }],
          candidateAssetIds: [],
        }),
      );
    const open = async (person: FixturePerson, assetId: string) => {
      const opened = await c.openExposure(person.authority, {
        commandId: randomUUID(),
        target: { kind: 'scroll', assetId },
        origin: { kind: 'direct' },
        capabilities: storyClient,
      });
      if (opened.kind !== 'opened') throw new Error('fixture open refused');
      const activated = await c.activateExposure(person.authority, {
        commandId: randomUUID(),
        exposureId: opened.outcome.exposureId,
      });
      if (activated.kind !== 'activated') throw new Error('fixture activation refused');
    };

    it('starts anew for a Scroll that is told anew, and stands when a v4 is only corrected', async () => {
      const old = await holdV3(database.db, 'fence');
      await release(old);
      const unit = (
        await database.db
          .selectFrom('content.asset_revisions')
          .select('explanation_unit_id')
          .where('asset_id', '=', old.assetId)
          .executeTakeFirstOrThrow()
      ).explanation_unit_id;
      const reader = await recordingPerson(database);
      await open(reader, old.assetId);
      expect(await met(reader)).toEqual([unit]);
      expect((await history(reader, unit)).established).toMatchObject([{ encountered: true }]);

      const story = await storeStory(database.db, { replaces: { assetId: old.assetId, revision: 1, unit } });
      expect(await met(reader)).toEqual([]);
      expect(await history(reader, unit)).toMatchObject({ recent: [], established: [{ encountered: false }] });

      await open(reader, old.assetId);
      expect(await met(reader)).toEqual([unit]);
      await storeStory(database.db, { replaces: story });
      expect(await met(reader)).toEqual([unit]);
      expect((await history(reader, unit)).established).toMatchObject([{ encountered: true }]);
    });

    it('is not a Scroll whose cover was passed: only opening it is meeting it', async () => {
      const reader = await recordingPerson(database);
      const discover = { target: { kind: 'discover' as const }, capabilities: storyClient };
      const dealt = await c.navigate(reader.authority, { commandId: randomUUID(), ...discover });
      if (dealt.kind !== 'accepted' || dealt.outcome.status !== 'ready') throw new Error('CI fixture expected ready');
      const hand: EncounterOffer[] = [dealt.outcome.offer, ...dealt.outcome.bufferedOffers];
      expect(hand.length).toBeGreaterThan(1);
      expect(hand.every((offer) => offer.cover?.version === 'offer-cover.v3')).toBe(true);
      const [opened, ...passed] = hand;
      await c.activateOffer(reader.authority, {
        commandId: randomUUID(),
        target: {
          kind: 'offer' as const,
          sessionId: dealt.outcome.sessionId,
          offerId: opened!.offerId,
          expectedIntentRevision: dealt.outcome.intentRevision,
        },
        passes: passed.map((offer) => ({ offerId: offer.offerId, onScreen: 'over_5s', way: 'next_cover' })),
      });
      const stored = await database.db
        .selectFrom('experience.cover_outcomes')
        .select(['asset_id', 'outcome'])
        .where('universe_id', '=', reader.universeId)
        .where('outcome', '=', 'passed')
        .execute();
      expect(stored.map((row) => row.asset_id).sort()).toEqual(passed.map((offer) => offer.assetId).sort());
      const unit = await database.db
        .selectFrom('content.asset_revisions')
        .select('explanation_unit_id')
        .where('asset_id', '=', opened!.assetId)
        .where('revision', '=', opened!.assetRevision)
        .executeTakeFirstOrThrow();
      expect(await met(reader)).toEqual([unit.explanation_unit_id]);
    });
  });
});
