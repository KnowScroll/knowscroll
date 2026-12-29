import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';

/**
 * A stored Scroll of a format nothing reads any more, put in place by plain SQL with a tiny document: such rows stay in the library for good, and
 * nothing here may need more of them than this (invented words, a labelled CI fixture).
 */
export async function storeOldRow(
  db: Kysely<Database>,
  options: {
    readonly assetId?: string;
    readonly revision?: number;
    readonly unit?: string;
    readonly topicId?: string;
    /** Waits at the review gate, as an old library Scroll that nobody has read. */
    readonly held?: boolean;
    readonly document?: Readonly<Record<string, unknown>>;
    /** What its parts rested on, as the old formats kept it. */
    readonly provenance?: Readonly<Record<string, unknown>>;
  } = {},
): Promise<{ readonly assetId: string; readonly revision: number }> {
  const { assetId = randomUUID(), revision = 1, held = false } = options;
  const unit = options.unit ?? `ci-old-${assetId.slice(0, 8)}`;
  const document = JSON.stringify(
    options.document ?? {
      schemaVersion: 'scroll-document.v3',
      assetId,
      revision,
      title: 'An old Scroll about the moon Orrin',
      dek: 'Two bulges, one moon.',
      sections: [{ id: 's1', title: 'Bulges', beats: [{ id: 'b1', kind: 'plain', text: 'Orrin pulls the sea.' }] }],
    },
  );
  const version = (JSON.parse(document) as { schemaVersion: string }).schemaVersion;
  await db.transaction().execute(async (trx) => {
    if (revision === 1)
      await sql`insert into content.assets (id, revision, kind, status)
        values (${assetId}::uuid, 1, 'scroll', ${held ? 'held' : 'admitted'})`.execute(trx);
    await sql`insert into content.asset_revisions
        (asset_id, revision, provenance_kind, document_version, document, document_sha256, explanation_unit_id, language, title, reading_facts)
      values (${assetId}::uuid, ${revision}, 'generated', ${version}, ${document}::jsonb, ${'0'.repeat(64)}, ${unit}, 'en',
        'An old Scroll about the moon Orrin', '{}'::jsonb)`.execute(trx);
    if (options.provenance !== undefined)
      await sql`insert into content.asset_provenance (asset_id, revision, provenance_version, provenance)
        values (${assetId}::uuid, ${revision}, 'scroll-provenance.v3', ${JSON.stringify(options.provenance)}::jsonb)`.execute(
        trx,
      );
    if (revision > 1 && !held)
      await sql`update content.assets set revision = ${revision} where id = ${assetId}::uuid`.execute(trx);
    if (held)
      await sql`insert into content.revision_reviews (asset_id, revision, state) values (${assetId}::uuid, ${revision}, 'held')`.execute(
        trx,
      );
    if (options.topicId !== undefined)
      await sql`insert into content.encounter_topics (asset_id, asset_revision, topic_id, role, weight)
        values (${assetId}::uuid, ${revision}, ${options.topicId}, 'primary', 1)`.execute(trx);
  });
  return { assetId, revision };
}
