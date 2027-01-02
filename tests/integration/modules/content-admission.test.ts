import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { checkScroll } from '@knowscroll/scroll-model/admission';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { storeStory } from '../support/story.js';

describe('admission of a Scroll (real database)', () => {
  let database: TestDatabase<Database>;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('content_admission');
  });
  afterAll(async () => {
    await database.drop();
  });

  async function rows(assetId: string) {
    const revisions = await database.db
      .selectFrom('content.asset_revisions')
      .select(['revision', 'provenance_kind', 'document_version', 'document_sha256', 'document', 'reading_facts'])
      .where('asset_id', '=', assetId)
      .orderBy('revision')
      .execute();
    const provenance = await database.db
      .selectFrom('content.asset_provenance')
      .select(['revision', 'provenance'])
      .where('asset_id', '=', assetId)
      .orderBy('revision')
      .execute();
    const asset = await database.db
      .selectFrom('content.assets')
      .select(['kind', 'status', 'revision'])
      .where('id', '=', assetId)
      .executeTakeFirst();
    return { revisions, provenance, asset };
  }

  it('stores the document and what it rests on in separate tables, and the document names nothing internal', async () => {
    const { assetId } = await storeStory(database.db);
    const stored = await rows(assetId);
    expect(stored.asset).toEqual({ kind: 'scroll', status: 'admitted', revision: 1 });
    const [revision] = stored.revisions;
    expect(revision).toMatchObject({ provenance_kind: 'authored_editorial', document_version: 'scroll-document.v4' });
    expect(checkScroll(revision?.document).kind).toBe('valid');
    const document = revision?.document as { [key: string]: unknown };
    for (const internal of ['claims', 'sources', 'citations', 'checks', 'production'])
      expect(Object.keys(document)).not.toContain(internal);
    expect(JSON.stringify(document)).not.toContain('CI fixture passage');
    expect(stored.provenance[0]?.provenance).toMatchObject({
      production: { kind: 'authored-editorial' },
      documentSha256: revision?.document_sha256,
    });
    expect(revision?.reading_facts).toMatchObject({ v: 5 });
  });

  it('adds a revision and leaves the one before it as it was', async () => {
    const first = await storeStory(database.db);
    const before = (await rows(first.assetId)).revisions[0];
    await storeStory(database.db, { replaces: first, parts: { title: 'The same Scroll, told better' } });
    const after = await rows(first.assetId);
    expect(after.asset?.revision).toBe(2);
    expect(after.revisions[0]).toEqual(before);
    expect(after.provenance.map((entry) => entry.revision)).toEqual([1, 2]);
    // The document says which revision it is, inside its own hash.
    expect(after.revisions[1]?.document).toMatchObject({ revision: 2 });
    expect(after.revisions[1]?.document_sha256).not.toBe(before?.document_sha256);
  });

  it('keeps shared content out of personal storage: no universe or account column on the content tables', async () => {
    const columns = await sql<{ table_name: string; column_name: string }>`
      select table_name, column_name from information_schema.columns
      where table_schema = 'content' and (column_name = 'universe_id' or column_name like '%account_id')`.execute(
      database.db,
    );
    expect(columns.rows).toEqual([]);
  });
});
