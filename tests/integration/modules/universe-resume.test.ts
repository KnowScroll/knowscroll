import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  admitContinuity,
  admitLibraryContinuityUseCase,
  makeAdmissionStore,
} from '@knowscroll/backend/modules/content/nest-providers';
import type { NavigationOutcome } from '@knowscroll/contracts';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { scrollUseCases, starterSource, textCapabilities } from '../support/scroll.js';

/**
 * "Resume Part 2 of 3" on the Universe (v3 S-4, D-215): the next Part of a series the person has
 * started and not yet opened, read from their own openings only. Labelled CI fixtures on real
 * PostgreSQL: the Scrolls are the starter document under the recipes' identities, and the Seasons
 * series is admitted by the real `admit-continuity`. Nothing here is generated content.
 */
type Cases = Awaited<ReturnType<typeof scrollUseCases>>;
type Ready = Extract<NavigationOutcome, { status: 'ready' }>;

function ready(result: Awaited<ReturnType<Cases['navigate']>>): Ready {
  expect(result).toMatchObject({ kind: 'accepted', outcome: { status: 'ready' } });
  if (result.kind !== 'accepted' || result.outcome.status !== 'ready') throw new Error('CI fixture expected ready');
  return result.outcome;
}

describe('Resume on the Universe (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let cases: Cases;
  /** Every statement the use cases send. */
  let statements = 0;
  const parts: Record<'one' | 'two' | 'three', { assetId: string; assetRevision: number }> = {} as never;
  /** A Scroll of the same topic that is in no series. */
  let lone: { assetId: string; assetRevision: number };

  /** Admits the starter document under this identity; the same asset again under another title is its next revision. */
  async function importRevision(assetId: string, unit: string, title?: string) {
    const source = starterSource() as {
      assetId: string;
      publication: { explanationUnitId: string };
      draft: { title: string };
    };
    source.assetId = assetId;
    source.publication.explanationUnitId = `ci-resume-${unit}`;
    if (title !== undefined) source.draft.title = title;
    const imported = await cases.importScroll(source);
    if (imported.kind !== 'imported') throw new Error(`fixture admission refused for ${unit}`);
    return { assetId: imported.assetId, assetRevision: imported.revision };
  }

  /** A second admitted series, of two Parts, linked both ways. */
  async function admitPair(seriesId: string) {
    const one = await importRevision(randomUUID(), `${seriesId}-one`);
    const two = await importRevision(randomUUID(), `${seriesId}-two`);
    const authorityReference = `ci-${seriesId}`;
    const step = (source: typeof one, target: typeof one, direction: 'next' | 'previous', part: number) => ({
      linkId: randomUUID(),
      revision: 1,
      source,
      target,
      direction,
      relation: { kind: 'series_step' as const, seriesId, seriesRevision: 1, part },
      strength: 1,
      authorityReference,
    });
    await makeAdmissionStore(database.db).inAdmission((tx) =>
      admitContinuity(tx, {
        authorityReference,
        series: [
          {
            seriesId,
            seriesRevision: 1,
            units: [
              { ...one, part: 1 },
              { ...two, part: 2 },
            ],
          },
        ],
        links: [step(one, two, 'next', 2), step(two, one, 'previous', 1)],
      }),
    );
    return { one, two };
  }

  beforeAll(async () => {
    database = await createTestDatabase<Database>('universe_resume');
    const counted = database.db.withPlugin({
      transformQuery: ({ node }) => {
        statements += 1;
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    });
    cases = await scrollUseCases({ ...database, db: counted });
    const publish = async (key: RecipeKey) => {
      const imported = await importRevision(RECIPES[key].assetId, key);
      await database.db
        .insertInto('content.encounter_topics')
        .values({
          asset_id: imported.assetId,
          asset_revision: imported.assetRevision,
          topic_id: 'earth.seasons',
          role: 'primary',
          weight: 1,
        })
        .execute();
      return imported;
    };
    parts.one = await publish('seasons');
    parts.two = await publish('seasons-hemispheres');
    parts.three = await publish('seasons-elsewhere');
    lone = await publish('seasons-limits');
    expect(await admitLibraryContinuityUseCase(database.db)({ dryRun: false })).toMatchObject({
      seriesRevisionsAdmitted: 1,
    });
  });
  afterAll(async () => {
    await cases.close();
    await database.drop();
  });

  /** Opens the exact Scroll as the person's own reading, and activates it: they have been on it. */
  async function readPart(
    person: FixturePerson,
    target: { assetId: string; assetRevision: number },
    recordingGeneration?: number,
  ) {
    const generation = recordingGeneration === undefined ? {} : { recordingGeneration };
    const open = ready(
      await cases.navigate(person.authority, {
        commandId: randomUUID(),
        target: { kind: 'return', ...target },
        capabilities: textCapabilities,
        ...generation,
      }),
    );
    const activated = await cases.activateOffer(person.authority, {
      commandId: randomUUID(),
      target: {
        kind: 'offer',
        sessionId: open.sessionId,
        offerId: open.offer.offerId,
        expectedIntentRevision: open.intentRevision,
      },
      ...generation,
    });
    expect(activated.kind).toBe('accepted');
  }
  const resumeOf = async (person: FixturePerson) => {
    const result = await cases.readResume(person.authority);
    if (result.kind !== 'read') throw new Error('CI expected a read');
    return result.resume;
  };

  it('offers nothing to a person who has opened nothing', async () => {
    expect(await resumeOf(await seedPerson(database.db))).toBeNull();
  });

  it('offers the next Part of the series after Part 1, counted from the admitted series, then Part 3, then nothing', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    expect(await resumeOf(person)).toEqual({
      assetId: parts.two.assetId,
      title: expect.any(String) as string,
      part: 2,
      total: 3,
    });
    await readPart(person, parts.two);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.three.assetId, part: 3, total: 3 });
    // The last Part has no next one, and a Part the person has opened is not offered again.
    await readPart(person, parts.three);
    expect(await resumeOf(person)).toBeNull();
  });

  it('offers nothing for a Part read while recording was paused (D-284), and the next Part for one read after a resume', async () => {
    const person = await seedPerson(database.db);
    await sql`update identity.universes set recording_on = false, recording_generation = 2
      where id = ${person.universeId}::uuid`.execute(database.db);
    await readPart(person, parts.one, 2);
    // The exposure exists, because it served the Part, but a paused person has no record of reading to pick up from.
    expect(
      await database.db
        .selectFrom('experience.exposures')
        .select('made_while_paused')
        .where('universe_id', '=', person.universeId)
        .execute(),
    ).toEqual([{ made_while_paused: true }]);
    expect(await resumeOf(person)).toBeNull();
    await sql`update identity.universes set recording_on = true, recording_generation = 3
      where id = ${person.universeId}::uuid`.execute(database.db);
    expect(await resumeOf(person)).toBeNull();
    await readPart(person, parts.one, 3);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId, part: 2, total: 3 });
  });

  it("is the person's own reading only: another person reading on never moves it or makes one", async () => {
    const mine = await seedPerson(database.db);
    const other = await seedPerson(database.db);
    await readPart(mine, parts.one);
    expect(await resumeOf(other)).toBeNull();
    // Someone else reaching Part 3 changes nothing about where I would pick up.
    await readPart(other, parts.one);
    await readPart(other, parts.two);
    await readPart(other, parts.three);
    expect(await resumeOf(mine)).toMatchObject({ assetId: parts.two.assetId, part: 2 });
    expect(await resumeOf(other)).toBeNull();
  });

  it('looks only at the own openings of the caller: nine later openings by someone else do not crowd it out', async () => {
    const mine = await seedPerson(database.db);
    const crowd = await seedPerson(database.db);
    await readPart(mine, parts.one);
    // The query takes the newest eight openings; nine newer ones in another universe must not take their place.
    for (let opening = 0; opening < 9; opening++) await readPart(crowd, parts.one);
    expect(await resumeOf(mine)).toMatchObject({ assetId: parts.two.assetId, part: 2, total: 3 });
  });

  it('does not offer a Part after a long absence, and a Scroll the person opened only once is not "resumed" beyond the window', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    expect(await resumeOf(person)).not.toBeNull();
    await sql`update experience.exposures set activated_at = now() - interval '40 days'
      where universe_id = ${person.universeId}::uuid`.execute(database.db);
    expect(await resumeOf(person)).toBeNull();
  });

  it('picks up from openings of Scrolls only, not from an exposure recorded as a Reel', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId });
    await sql`update experience.exposures set kind = 'reel' where universe_id = ${person.universeId}::uuid`.execute(
      database.db,
    );
    expect(await resumeOf(person)).toBeNull();
  });

  async function hide(person: FixturePerson, assetId: string) {
    await sql`insert into experience.action_state (universe_id, privacy_epoch, asset_id, hidden)
      values (${person.universeId}::uuid, 1, ${assetId}::uuid, true)`.execute(database.db);
  }

  it('passes over a next Part that is hidden, and offers the one after an earlier opening instead', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.two);
    await readPart(person, parts.one);
    // Part 1 is the newest opening, but its next Part has been opened; Part 3, after the older opening, has not.
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.three.assetId, part: 3 });
    await hide(person, parts.three.assetId);
    expect(await resumeOf(person)).toBeNull();
    const other = await seedPerson(database.db);
    await readPart(other, parts.one);
    await hide(other, parts.two.assetId);
    expect(await resumeOf(other)).toBeNull();
  });

  it('offers no Part that was withdrawn, none after a withdrawn Scroll, and none over a retired link', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    const setStatus = (assetId: string, status: 'admitted' | 'withdrawn') =>
      database.db.updateTable('content.assets').set({ status }).where('id', '=', assetId).execute();
    const setLink = (active: boolean) =>
      database.db
        .updateTable('content.continuity_links')
        .set({ active })
        .where('source_asset_id', '=', parts.one.assetId)
        .where('direction', '=', 'next')
        .execute();
    for (const [retire, restore] of [
      [() => setStatus(parts.two.assetId, 'withdrawn'), () => setStatus(parts.two.assetId, 'admitted')],
      [() => setStatus(parts.one.assetId, 'withdrawn'), () => setStatus(parts.one.assetId, 'admitted')],
      [() => setLink(false), () => setLink(true)],
    ] as const) {
      expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId });
      try {
        await retire();
        expect(await resumeOf(person)).toBeNull();
      } finally {
        await restore();
      }
    }
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId });
  });

  it('goes only forward: a person who came in at a later Part is never offered an earlier one', async () => {
    const last = await seedPerson(database.db);
    await readPart(last, parts.three);
    expect(await resumeOf(last)).toBeNull();
    const middle = await seedPerson(database.db);
    await readPart(middle, parts.two);
    expect(await resumeOf(middle)).toMatchObject({ assetId: parts.three.assetId, part: 3 });
    await hide(middle, parts.three.assetId);
    expect(await resumeOf(middle)).toBeNull();
  });

  it('forgets an opening of an earlier privacy epoch', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId });
    await sql`update identity.universes set privacy_epoch = 2 where id = ${person.universeId}::uuid`.execute(
      database.db,
    );
    const now = { ...person, authority: { ...person.authority, privacyEpoch: 2 } };
    expect(await resumeOf(now)).toBeNull();
  });

  it('follows the series from the exact revision that was opened, not from another revision of the same Scroll', async () => {
    const pair = await admitPair('ci-resume-corrected');
    const before = await seedPerson(database.db);
    await readPart(before, pair.one);
    const corrected = await importRevision(pair.one.assetId, 'ci-resume-corrected-one', 'CI corrected wording');
    expect(corrected).toEqual({ assetId: pair.one.assetId, assetRevision: 2 });
    // The series was admitted for revision 1 and says nothing of revision 2.
    const after = await seedPerson(database.db);
    await readPart(after, corrected);
    expect(await resumeOf(before)).toMatchObject({ assetId: pair.two.assetId, part: 2, total: 2 });
    expect(await resumeOf(after)).toBeNull();
    // Nor does the opening of revision 2 count as a newer opening of revision 1, for someone who has opened both.
    await readPart(before, parts.one);
    await readPart(before, corrected);
    expect(await resumeOf(before)).toMatchObject({ assetId: parts.two.assetId, total: 3 });
  });

  it('looks at the newest eight openings: an eighth later one puts the series out of sight', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    for (let opening = 0; opening < 7; opening++) await readPart(person, lone);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId });
    await readPart(person, lone);
    expect(await resumeOf(person)).toBeNull();
  });

  it('continues the series that was opened last, whichever of two that is', async () => {
    const pair = await admitPair('ci-resume-order');
    const person = await seedPerson(database.db);
    await readPart(person, pair.one);
    await readPart(person, parts.one);
    expect(await resumeOf(person)).toMatchObject({ assetId: parts.two.assetId, total: 3 });
    await readPart(person, pair.one);
    expect(await resumeOf(person)).toMatchObject({ assetId: pair.two.assetId, total: 2 });
  });

  it('asks the database no more for eight openings with nothing to offer than for one, and for no openings only for those', async () => {
    const person = await seedPerson(database.db);
    await hide(person, parts.two.assetId);
    const statementsOfARead = async () => {
      statements = 0;
      expect(await resumeOf(person)).toBeNull();
      return statements;
    };
    const afterNone = await statementsOfARead();
    await readPart(person, parts.one);
    const afterOne = await statementsOfARead();
    for (let opening = 1; opening < 8; opening++) await readPart(person, parts.one);
    expect(afterNone).toBeGreaterThan(0);
    // The next Parts, which of them are hidden and which are opened.
    expect(afterOne).toBe(afterNone + 3);
    expect(await statementsOfARead()).toBe(afterOne);
  });

  it('is a read: it writes no exposure, receipt or revision', async () => {
    const person = await seedPerson(database.db);
    await readPart(person, parts.one);
    const count = async () =>
      (
        await sql<{ exposures: number; receipts: number; revision: number }>`
          select (select count(*) from experience.exposures where universe_id = ${person.universeId}::uuid)::int as exposures,
                 (select count(*) from receipts.personal_commands where universe_id = ${person.universeId}::uuid)::int as receipts,
                 (select revision from identity.universes where id = ${person.universeId}::uuid)::int as revision`.execute(
          database.db,
        )
      ).rows[0];
    const before = await count();
    await resumeOf(person);
    await resumeOf(person);
    expect(await count()).toEqual(before);
  });
});
