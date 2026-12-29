import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertCutroomV2Reel, setTwinClaims, type V2Shot } from '../support/cutroom-v2-reel.js';
import { geographyWorld, topic, facet, otherFacet, type GeographyWorld } from '../support/geography-world.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { activatedAgo } from '../support/observations.js';
import { playbackRandom, recordPlayback } from '../support/reel-playback.js';
import { textCapabilities } from '../support/scroll.js';
import { storeStory } from '../support/story.js';

/**
 * Watching a cutroom-v2 Reel counts toward formation (#912, #906, #674; evidence `reel-segment-seen.v1`, D-471). The Reel's coverage
 * is decided from its real shot times; a viewer's player reports (made by the app's own recorder from jittered ticks) are qualified,
 * and a facet is credited only when the segments it needs were watched. Fixtures only: no engine, no provider, no spend.
 */
const SHOTS: readonly V2Shot[] = [
  { start_s: 0, end_s: 4.2, facts: ['f1'] },
  { start_s: 4.2, end_s: 9.1, facts: ['f2'] },
  { start_s: 9.1, end_s: 13, facts: ['f3'] },
  { start_s: 13, end_s: 18.5, facts: ['f4'] },
  { start_s: 18.5, end_s: 24, facts: ['f5'] },
  { start_s: 24, end_s: 29.98, facts: ['f6'] },
];
const documented = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((claimId) => ({ claimId, truthState: 'documented' }));
const capabilities = { ...textCapabilities, documentSchemas: ['scroll-document.v1', 'reel-document.v1'] };

describe('watching a cutroom-v2 Reel (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('cutroom_v2_watched');
  });
  afterAll(() => world.close());

  /** A twin Scroll with its own coverage of `facet`, and a cutroom-v2 Reel of it whose shots map `facet` and `otherFacet`. */
  async function reelOfTwin() {
    const fixture = await world.fixture(undefined, topic, [facet]);
    const twin = { assetId: fixture.assetId, revision: fixture.revision, unit: fixture.unit };
    await setTwinClaims(world.database.db, twin, documented);
    const reel = await insertCutroomV2Reel(
      world.database.db,
      { twin, shots: SHOTS },
      { explanationUnitId: twin.unit, topicId: topic, facetId: facet, supportingFacetId: otherFacet },
    );
    expect(reel.outcome).toMatchObject({ kind: 'admitted' });
    return reel;
  }

  /** The same for a story: each shot cites a claim that one of its paragraphs rests on. */
  async function reelOfStory() {
    const { db } = world.database;
    const story = await storeStory(db, { topicId: topic });
    const { provenance } = await db
      .selectFrom('content.asset_provenance')
      .select('provenance')
      .where('asset_id', '=', story.assetId)
      .executeTakeFirstOrThrow();
    const { claims } = provenance as { claims: { claimId: string }[] };
    const reel = await insertCutroomV2Reel(
      db,
      { twin: story, shots: SHOTS.map((shot, at) => ({ ...shot, facts: [claims[at]!.claimId] })) },
      { explanationUnitId: story.unit, topicId: topic, facetId: facet, supportingFacetId: otherFacet },
    );
    expect(reel.outcome).toMatchObject({ kind: 'admitted' });
    return reel;
  }

  let traces = 0;
  /** The person watches the Reel (continuous plays in media milliseconds, a seek between) and the projections run. */
  async function watch(
    p: FixturePerson,
    reel: { assetId: string; revision: number; durationMs: number },
    plays: readonly (readonly [number, number])[] = [[0, reel.durationMs]],
  ) {
    const { c, database } = world;
    const opened = await c.openExposure(p.authority, {
      commandId: randomUUID(),
      target: { kind: 'reel', assetId: reel.assetId },
      origin: { kind: 'direct' },
      capabilities,
    });
    if (opened.kind !== 'opened') throw new Error(`CI Reel open refused: ${JSON.stringify(opened)}`);
    const activated = await c.activateExposure(p.authority, {
      commandId: randomUUID(),
      exposureId: opened.outcome.exposureId,
    });
    if (activated.kind !== 'activated') throw new Error('CI Reel activation refused');
    const exposure = { exposureId: opened.outcome.exposureId, assetId: reel.assetId, assetRevision: reel.revision };
    await activatedAgo(database.db, exposure.exposureId, 20);
    const { events } = await recordPlayback(exposure, {
      durationMs: reel.durationMs,
      spans: plays,
      random: playbackRandom(++traces),
    });
    expect(await c.ingestObservations(p.authority, { instrumentationVersion: 1, events })).toMatchObject({
      kind: 'ingested',
      accepted: events.length,
    });
    const job = { v: 1 as const, universeId: p.universeId, privacyEpoch: 1, exposureId: exposure.exposureId };
    expect(await c.projectScrollReading(job)).toMatchObject({ kind: 'applied', qualification: 'qualified' });
    await c.projectActivity(job);
  }

  /** The facets a person's watching credits, from the recording projection or the legacy one. */
  async function credited(p: FixturePerson) {
    const { db } = world.database;
    const rows = [
      ...(await db
        .selectFrom('personal_context.recording_coverage_references')
        .select(['facet_id'])
        .where('universe_id', '=', p.universeId)
        .execute()),
      ...(await db
        .selectFrom('personal_context.coverage_references')
        .select(['facet_id'])
        .where('universe_id', '=', p.universeId)
        .execute()),
    ];
    return rows.map((row) => row.facet_id).sort();
  }

  it('credits both facets to a full watch', async () => {
    const reel = await reelOfTwin();
    const p = await seedPerson(world.database.db);
    await watch(p, reel);
    expect(await credited(p)).toEqual([facet, otherFacet].sort());
  });

  it('credits the Reel of a story by what was watched of it', async () => {
    const reel = await reelOfStory();
    const p = await seedPerson(world.database.db);
    await watch(p, reel, [
      [0, 10_000],
      [11_500, reel.durationMs],
    ]);
    expect(await credited(p)).toEqual([otherFacet]);
  });

  it('does not credit a segment the viewer skipped, but credits the facets whose segments they watched', async () => {
    const reel = await reelOfTwin();
    // Seeks over the middle of the third shot (10 to 11.5 s; a segment counts when 95% of it and a second either side was watched): the primary facet needs s1, s3 and s6, the supporting facet s5 and s6.
    const skipping = await seedPerson(world.database.db);
    await watch(skipping, reel, [
      [0, 10_000],
      [11_500, reel.durationMs],
    ]);
    expect(await credited(skipping)).toEqual([otherFacet]);
    // Seeks over the middle of the fifth shot (20 to 21.5 s): the supporting facet needs it, the primary facet does not.
    const other = await seedPerson(world.database.db);
    await watch(other, reel, [
      [0, 20_000],
      [21_500, reel.durationMs],
    ]);
    expect(await credited(other)).toEqual([facet]);
  });
});
