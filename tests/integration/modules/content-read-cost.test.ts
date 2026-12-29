/**
 * The feed's retrieval and a place's read, on real PostgreSQL: how many statements they send does not grow with what they read
 * (#1069), and what they remember of a document never answers for whether it may still be read. Labelled CI fixtures: the
 * hand-written document v3 under fresh ids, and Reel rows with no media. Nothing here is product data.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import type { PersonalScopeTx } from '@knowscroll/backend/modules/identity';
import {
  coverageHeadPorts,
  makeAdmissionStore,
  makeReviewGate,
  readDiscoveryCandidates,
  readRegionEncounterCandidates,
} from '@knowscroll/backend/modules/content/nest-providers';
import { compileEditorialSourceV3 } from '../../../packages/backend/src/modules/content/adapters/scroll-compiler-v3.js';
import { admitRecipeCoverage } from '../../../packages/backend/src/modules/content/application/admit-recipe-coverage.js';
import { capturing } from '../load/measure.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { documentV3Source } from '../support/scroll.js';
import { capabilitiesOf } from '../support/capabilities.js';
import { seedReel } from '../support/thread-fixtures.js';

const topicId = 'earth.seasons';
const capabilities = capabilitiesOf('scroll-document.v3', 'reel-document.v1');

describe('what reading many Scrolls costs, and what is remembered of them (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let person: FixturePerson;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('content_read_cost');
    person = await seedPerson(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  interface Scroll {
    readonly assetId: string;
    readonly unit: string;
  }

  /** Stores a revision of a fixture Scroll with its topic and its coverage of `facetId`, as an import does. */
  async function admit(scroll: Scroll, facetId: string, revision = 1, held = false): Promise<void> {
    const source = { ...documentV3Source('seasons'), assetId: scroll.assetId, explanationUnitId: scroll.unit };
    const compiled = compileEditorialSourceV3(source, revision);
    if (compiled.kind !== 'compiled') throw new Error('CI fixture did not compile');
    const store = makeAdmissionStore(database.db);
    const ref = { assetId: scroll.assetId, assetRevision: revision };
    await store.inAdmission((tx) =>
      store.storeRevision(tx, {
        assetId: scroll.assetId,
        revision,
        provenanceKind: 'authored_editorial',
        compiled,
        createsAsset: revision === 1,
        held,
      }),
    );
    const recipe = { explanationUnitId: scroll.unit, topicId, facetId };
    const covered = await store.inAdmission((tx) => admitRecipeCoverage(coverageHeadPorts, tx, recipe, ref));
    if (covered.kind !== 'admitted') throw new Error('CI fixture has no coverage');
  }

  /** `count` Scrolls of one place, every other one with a Reel twin. */
  async function place(facetId: string, count: number): Promise<Scroll[]> {
    const scrolls: Scroll[] = [];
    for (let n = 0; n < count; n += 1) {
      const assetId = randomUUID();
      const scroll = { assetId, unit: `ci-read-cost-${assetId}` };
      await admit(scroll, facetId);
      if (n % 2 === 0) {
        const reel = await seedReel(database.db, { title: 'CI twin' });
        await sql`update content.asset_revisions set explanation_unit_id=${scroll.unit} where asset_id=${reel.assetId}::uuid`.execute(
          database.db,
        );
      }
      scrolls.push(scroll);
    }
    return scrolls;
  }

  const inScope = async <T>(work: (scope: PersonalScopeTx) => Promise<T>): Promise<T> => {
    const entered = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, work);
    if (entered.kind !== 'entered') throw new Error('CI scope refused');
    return entered.value;
  };
  const readPlace = (facetId: string) =>
    inScope(async (scope) => {
      const read = await readRegionEncounterCandidates(scope, {
        topicId,
        facetId,
        truthStatus: 'factual',
        capabilities,
      });
      if (read.kind !== 'read') throw new Error('CI place refused');
      return read.candidates.map(({ encounter }) => encounter);
    });
  const readFeed = (limit = 100) =>
    inScope((scope) =>
      readDiscoveryCandidates(scope, { languages: ['en'], formats: ['scroll', 'reel'], capabilities, limit }),
    );

  it('sends as many statements for a full place and feed as for a small one', async () => {
    const cost = async (read: () => Promise<readonly unknown[]>) => {
      const { value, queries } = await capturing(read);
      return { items: value.length, statements: queries.length };
    };
    const [small, large] = ['earth.seasons.axial-tilt', 'earth.seasons.hemispheres'] as const;

    await place(small, 2);
    const fewFirst = { place: await cost(() => readPlace(small)), feed: await cost(readFeed) };
    const fewAgain = { place: await cost(() => readPlace(small)), feed: await cost(readFeed) };
    await place(large, 30);
    const manyFirst = { feed: await cost(readFeed), place: await cost(() => readPlace(large)) };
    const manyAgain = { feed: await cost(readFeed), place: await cost(() => readPlace(large)) };

    expect([fewFirst.place.items, fewFirst.feed.items]).toEqual([3, 3]);
    expect([manyFirst.place.items, manyFirst.feed.items]).toEqual([45, 48]);
    // One statement per kind of thing read, however many there are of it.
    expect(manyFirst.place.statements).toBeLessThanOrEqual(fewFirst.place.statements);
    expect(manyFirst.feed.statements).toBeLessThanOrEqual(fewFirst.feed.statements + 1);
    expect(manyAgain.place.statements).toBe(fewAgain.place.statements);
    expect(manyAgain.feed.statements).toBe(fewAgain.feed.statements);
    // What is remembered saves the reads of the documents.
    expect(manyAgain.place.statements).toBeLessThan(manyFirst.place.statements);
    expect(manyAgain.feed.statements).toBeLessThan(manyFirst.feed.statements);
  });

  it('stops offering a Scroll it remembers once it is withdrawn, corrected or its coverage retracted', async () => {
    const facetId = 'earth.seasons.elsewhere';
    const [withdrawn, corrected, retracted, kept] = (await place(facetId, 4)) as [Scroll, Scroll, Scroll, Scroll];
    const offered = async (scroll: Scroll) => {
      const revisionIn = (found: readonly { readonly assetId: string; readonly assetRevision: number }[]) =>
        found.find((encounter) => encounter.assetId === scroll.assetId)?.assetRevision;
      return { place: revisionIn(await readPlace(facetId)), feed: revisionIn(await readFeed()) };
    };
    for (const scroll of [withdrawn, corrected, retracted, kept])
      expect(await offered(scroll)).toEqual({ place: 1, feed: 1 });

    await database.db
      .updateTable('content.assets')
      .set({ status: 'withdrawn' })
      .where('id', '=', withdrawn.assetId)
      .execute();
    expect(await offered(withdrawn)).toEqual({ place: undefined, feed: undefined });

    // A correction held for review changes nothing; released, it is the revision both reads give.
    await admit(corrected, facetId, 2, true);
    expect(await offered(corrected)).toEqual({ place: 1, feed: 1 });
    const release = { assetId: corrected.assetId, revision: 2, decidedBy: 'cli:ci-reviewer' };
    expect(await makeReviewGate(database.db).release(release)).toMatchObject({ kind: 'released' });
    expect(await offered(corrected)).toEqual({ place: 2, feed: 2 });

    await sql`insert into content.coverage_revisions
        (asset_id,asset_revision,revision,status,mapping_sha256,command_sha256,semantic_review_reference,mapping)
      select asset_id,asset_revision,2,'retracted',mapping_sha256,command_sha256,semantic_review_reference,mapping
      from content.coverage_revisions where asset_id=${retracted.assetId}::uuid`.execute(database.db);
    await sql`update content.coverage_heads set revision=2 where asset_id=${retracted.assetId}::uuid`.execute(
      database.db,
    );
    expect(await offered(retracted)).toEqual({ place: undefined, feed: 1 });
    expect(await offered(kept)).toEqual({ place: 1, feed: 1 });
  });
});
