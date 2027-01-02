import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { CatalogueSnapshot } from '../domain/catalogue/snapshot.js';
import { readCatalogueIn } from './catalogue-store.js';
import type { LibraryPassageSource, ReadLibraryPassages } from '../public.js';
import { isReadable } from './readable-sql.js';
import { notUnderReview } from './review-gate-sql.js';
import { proseBlocksOf } from './prose-blocks.js';

interface Row {
  asset_id: string;
  revision: number;
  title: string;
  summary: string;
  document: unknown;
}

/** The most Scrolls one read looks at: a bound on the documents parsed, not on the answer. */
const READ_LIMIT_MAX = 100;

/**
 * The topic IDs a library topic covers in one release of the catalogue: a system covers each of its servable planets, a planet itself
 * while it is a live planet of the catalogue. A topic that is not served yet, or retired, covers nothing a person is offered.
 */
export function topicIdsOf(
  catalogue: CatalogueSnapshot,
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
): readonly string[] {
  if (topic.kind === 'system') return catalogue.children(topic.id).map((planet) => planet.id);
  const planet = catalogue.concept(topic.id);
  return planet?.kind === 'topic' && planet.servable ? [topic.id] : [];
}

/** A Scroll made for a thread belongs to that thread and is nobody's daily item (D-049). */
const notOrdered = sql`not exists (select 1 from content.made_to_order_scrolls o where o.asset_id = r.asset_id)`;

/** The columns and joins both reads share: the current revision of an admitted Scroll that anyone may be served. */
const servedScrolls = sql`from content.assets a
  join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
  join content.discovery_revisions d on d.asset_id = r.asset_id and d.asset_revision = r.revision
  where a.status = 'admitted' and a.kind = 'scroll' and ${notOrdered} and ${isReadable('r.document_version')} and ${notUnderReview('r.asset_id', 'r.revision')}`;

/**
 * The library Scrolls under a topic with their prose (see `ReadLibraryPassages`). A Scroll counts under a topic when that
 * topic is its primary encounter topic. Reads the pool outside any transaction: shared, immutable content.
 */
export const makeReadLibraryPassages =
  (db: Kysely<Database>): ReadLibraryPassages =>
  async (topic, limit, only) => {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > READ_LIMIT_MAX) throw new Error('LIBRARY_PASSAGES_LIMIT');
    const topicIds = topicIdsOf(await readCatalogueIn(db), topic);
    if (topicIds.length === 0) return [];
    const result = await sql<Row>`select r.asset_id, r.revision, r.title, d.summary, r.document
      ${servedScrolls}
      ${only === undefined ? sql`` : sql`and r.asset_id = ${only.assetId}::uuid and r.revision = ${only.assetRevision}`}
      and exists (select 1 from content.encounter_topics t where t.asset_id = r.asset_id
        and t.asset_revision = r.revision and t.role = 'primary' and t.topic_id = any(${topicIds}::text[]))
      order by r.asset_id limit ${limit}`.execute(db);
    return result.rows.flatMap((row): LibraryPassageSource[] => {
      const blocks = proseBlocksOf(row.document);
      return blocks.length === 0
        ? []
        : [{ assetId: row.asset_id, assetRevision: row.revision, title: row.title, summary: row.summary, blocks }];
    });
  };
