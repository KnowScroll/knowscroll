import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { composeCutroomV2Operator } from '@knowscroll/backend/modules/content/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { startFakeCutroomV2, type FakeCutroomV2 } from '../support/fake-cutroom-v2.js';

/**
 * Local only: every cut of the old cutroom-v2 runs in `KS_TEST_CUTS_DIR` (a read-only copy, never in Git, never published as real,
 * D-467) is adopted as a test cut, followed, copied and published into a `ks_it_*` database, through the fake server's folder mode.
 * Skipped unless the variable is set. Prints a table of what became of each cut (and writes it to `KS_TEST_CUTS_TABLE` when set).
 * Needs ffmpeg's ffprobe on the PATH (or `KS_FFPROBE_PATH`) and room in the temp folder for the copied files.
 */
const cuts = process.env['KS_TEST_CUTS_DIR'];
const ffprobe = process.env['KS_FFPROBE_PATH'] ?? 'ffprobe';

/** The refusals the test material is expected to give: a film over 60 seconds, a file over 64 MiB. */
const EXPECTED_REFUSALS = new Set([
  'media_profile_refused',
  'media_size',
  // A folder with a reel.mp4 but no plan.json and timeline.json (an experiment's stills): no result to import, so it is not adopted.
  'not adopted: result_absent',
]);

interface Row {
  readonly job: string;
  readonly filmS: number | null;
  readonly mib: number | null;
  readonly outcome: string;
}

describe.skipIf(cuts === undefined)('every test cut of cutroom-v2 (local only)', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('cutroom_v2_cuts');
    root = await mkdtemp(join(tmpdir(), 'ks-test-cuts-'));
    fake = await startFakeCutroomV2({ runs: cuts!, ffprobe });
  });
  afterAll(async () => {
    await fake.close();
    await database.drop();
    await rm(root, { recursive: true, force: true });
  });

  it(
    'publishes each as a labelled fixture, and refuses only a film over 60 seconds or a file over 64 MiB',
    { timeout: 30 * 60_000 },
    async () => {
      const operator = composeCutroomV2Operator(database.db, {
        world: 'ci',
        origin: fake.url,
        token: fake.token,
        mediaRoot: join(root, 'media'),
        ffprobePath: ffprobe,
      });
      const rows: Row[] = [];
      for (const jobId of [...fake.jobs.keys()].sort()) {
        const adopted = await operator.adoptTest({ jobId });
        if (adopted.kind !== 'adopted') {
          rows.push({
            job: jobId,
            filmS: null,
            mib: null,
            outcome: `not adopted: ${adopted.kind === 'refused' ? adopted.code : adopted.kind}`,
          });
          continue;
        }
        const followed = await operator.follow({ attemptId: adopted.attemptId });
        const stored = (
          await sql<{
            result_json: { film_s: number; mp4: { bytes: number } } | null;
          }>`select result_json from content.cutroom_v2_attempts where id = ${adopted.attemptId}::uuid`.execute(
            database.db,
          )
        ).rows[0]!;
        rows.push({
          job: jobId,
          filmS: stored.result_json?.film_s ?? null,
          mib: stored.result_json === null ? null : Math.round((stored.result_json.mp4.bytes / 1024 / 1024) * 10) / 10,
          outcome:
            followed.kind === 'published'
              ? `published r${followed.revision}`
              : followed.kind === 'closed'
                ? followed.code
                : `${followed.kind}${'code' in followed ? `: ${followed.code}` : ''}`,
        });
      }
      const table = [
        '| cut | film s | MiB | outcome |',
        '|---|---|---|---|',
        ...rows.map((row) => `| ${row.job} | ${row.filmS ?? ''} | ${row.mib ?? ''} | ${row.outcome} |`),
      ].join('\n');
      process.stdout.write(`\n${table}\n`);
      if (process.env['KS_TEST_CUTS_TABLE'] !== undefined)
        await writeFile(process.env['KS_TEST_CUTS_TABLE'], `${table}\n`);

      const published = rows.filter((row) => row.outcome.startsWith('published'));
      const refused = rows.filter((row) => !row.outcome.startsWith('published'));
      // Every reel.mp4 in the folder is a row, however deep it is.
      const files = readdirSync(cuts!, { recursive: true }).filter((name) => /(^|[\\/])reel\.mp4$/.test(String(name)));
      expect(rows.length).toBe(files.length);
      expect(rows.length).toBe(fake.jobs.size);
      expect(refused.filter((row) => !EXPECTED_REFUSALS.has(row.outcome))).toEqual([]);
      expect(published.length).toBeGreaterThan(0);
      // Every Reel from a test cut is a fixture with the label, and none has coverage.
      const reels = await sql<{
        title: string;
        fixture: boolean;
      }>`select r.title, (r.document->>'fixture')::boolean as fixture
      from content.asset_revisions r join content.assets a on a.id = r.asset_id and a.kind = 'reel'`.execute(
        database.db,
      );
      expect(reels.rows).toHaveLength(published.length);
      expect(reels.rows.every((row) => row.fixture && row.title.startsWith('[Test cut] '))).toBe(true);
      expect((await sql`select 1 from content.coverage_heads`.execute(database.db)).rows).toHaveLength(0);
      expect(existsSync(cuts!)).toBe(true);
    },
  );
});
