import type { ReadEncounterAttribution, ReadPlayLevel } from '../public.js';
import type { EncounterTraits } from '../domain/traits.js';
import { coverOfDocument } from './offer-cover.js';
import { createHash } from 'node:crypto';
import { ClientCapabilities, ReelDocumentSchema } from '@knowscroll/contracts';
import { sql, type Kysely } from 'kysely';
import { readingMinutesOf } from '@knowscroll/scroll-model';
import { editionFor } from '@knowscroll/scroll-model/internal';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { canReadScroll } from './render-scroll.js';
import { readStoredScroll } from './stored-scroll.js';
import { isOneOf, makeRevisionFacts, revisionKey, type RevisionIdentity } from './revision-facts.js';
import { isReadable } from './readable-sql.js';
import { linksFrom, partOfRow } from './continuity-sql.js';
import { notUnderReview } from './review-gate-sql.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { distance, notOrdered, rotationCursor } from './discovery-sql.js';
import { laneAssetIds as laneAssetIdsOf } from './discovery-lanes.js';
import {
  DISCOVERY_MAX_TOPICS,
  validateDiscoveryLanes,
  validateTopics,
  validateUnseenFirst,
  type DiscoveryLane,
  type EncounterRef,
  type EncounterSnapshot,
  type TopicAttribution,
  type ReadDiscoveryCandidates,
  type ReadExactEncounter,
  type ReadOfferEncounter,
  type ReadOfferCovers,
  type ReadContinuations,
  type ResolveContinuityLink,
  type ReadEncounterTopics,
  type ReadSavedMetadata,
  type ReadSavedPageMetadata,
} from '../public.js';
type Row = RevisionIdentity & {
  kind: 'reel' | 'scroll';
  explanation_unit_id: string;
  title: string;
  summary: string;
  language: string;
  facets: string[];
  attribution_version: string;
  topics: EncounterSnapshot['topics'];
  siblings: EncounterSnapshot['siblings'];
  series: (NonNullable<EncounterSnapshot['series']> & { total: number }) | null;
};
type StoredDocument = RevisionIdentity & { kind: Row['kind']; document: unknown };

/** What discovery needs of a stored document: who can be given it, and its public traits. */
interface DocumentFacts {
  /** A valid document and the edition of the pictures of a Scroll, `undefined` for one no client can be given. */
  readonly renders: { readonly kind: 'reel' } | { readonly kind: 'scroll'; readonly edition: number } | undefined;
  readonly traits: EncounterTraits;
}

/** An entry is about 1 to 3 KiB, and one retrieval needs at most 100 current revisions. */
const REMEMBERED_DOCUMENTS = 2_000;

const documentFacts = makeRevisionFacts<StoredDocument, DocumentFacts>(
  REMEMBERED_DOCUMENTS,
  async (db, keys) =>
    (
      await sql<StoredDocument>`select r.asset_id,r.revision as asset_revision,r.document_sha256,r.admitted_at,a.kind,r.document
        from content.asset_revisions r join content.assets a on a.id=r.asset_id where ${isOneOf(keys)}`.execute(db)
    ).rows,
  ({ kind, document }) => {
    if (kind === 'reel')
      return {
        renders: ReelDocumentSchema.safeParse(document).success ? { kind } : undefined,
        traits: { playLevel: 'plain' },
      };
    // The reading time is counted from the words, because the document does not hold it.
    const scroll = readStoredScroll(document);
    return {
      renders: scroll && { kind, edition: editionFor(scroll.staging) },
      traits: { playLevel: 'stage', ...(scroll && { readingMinutes: readingMinutesOf(scroll) }) },
    };
  },
);

function canRender({ renders }: DocumentFacts, capabilities: unknown): boolean {
  if (renders === undefined) return false;
  if (renders.kind === 'scroll') return canReadScroll(capabilities, renders.edition);
  const c = ClientCapabilities.safeParse(capabilities);
  return c.success && c.data.documentSchemas.includes('reel-document.v1');
}
function snapshot(row: Row, facts: DocumentFacts, lane?: DiscoveryLane): EncounterSnapshot {
  validateTopics(row.topics);
  const series = row.series
    ? { seriesId: row.series.seriesId, seriesRevision: row.series.seriesRevision, part: row.series.part }
    : undefined;
  const seriesTotal = row.series?.total ?? 0;
  return {
    assetId: row.asset_id,
    assetRevision: row.asset_revision,
    kind: row.kind,
    explanationUnitId: row.explanation_unit_id,
    metadata: { kind: row.kind, title: row.title, summary: row.summary, language: row.language },
    topics: row.topics,
    facets: row.facets,
    siblings: row.siblings,
    ...(series ? { series } : {}),
    traits: { ...facts.traits, ...(seriesTotal > 0 ? { seriesTotal } : {}) },
    catalogWatermark: createHash('sha256')
      .update(
        JSON.stringify([
          row.document_sha256,
          row.attribution_version,
          row.topics.map((t) => [t.topicId, t.role, t.weight]),
          row.facets,
          row.siblings.map((s) => [s.assetId, s.assetRevision, s.kind]),
          series ? [series.seriesId, series.seriesRevision, series.part] : null,
        ]),
      )
      .digest('hex'),
    attributionVersion: row.attribution_version,
    ...(lane === undefined ? {} : { lane }),
  };
}
/**
 * One bounded join, no provenance or personal history; exact lookup may read an older admitted revision, but not one in a format of the past (D-536).
 * The document is left out: a read of many rows takes what it needs of it from `documentFacts`, and a read of one passes `r.document` in `more`.
 */
async function rows<T = Row>(
  db: Kysely<Database>,
  filter: ReturnType<typeof sql>,
  limit: number,
  more = sql``,
): Promise<readonly T[]> {
  const result =
    await sql<T>`select r.asset_id,r.revision as asset_revision,a.kind,r.explanation_unit_id,r.title,d.summary,r.language,d.facets,d.attribution_version,r.document_sha256,r.admitted_at${more},
    coalesce((select jsonb_agg(jsonb_build_object('topicId',t.topic_id,'role',t.role,'weight',t.weight) order by t.topic_id) from content.encounter_topics t where t.asset_id=r.asset_id and t.asset_revision=r.revision),'[]') as topics,
    coalesce((select jsonb_agg(s.value order by s.kind) from (select distinct on (aa.kind) aa.kind,jsonb_build_object('assetId',rr.asset_id,'assetRevision',rr.revision,'kind',aa.kind) as value from content.asset_revisions rr join content.assets aa on aa.id=rr.asset_id and aa.revision=rr.revision and aa.status='admitted' where rr.explanation_unit_id=r.explanation_unit_id and aa.kind<>a.kind and ${isReadable('rr.document_version')} order by aa.kind,rr.asset_id limit 2) s),'[]') as siblings,
    (select jsonb_build_object('seriesId',u.series_id,'seriesRevision',u.series_revision,'part',u.part,'total',(select count(*) from content.series_units t where t.series_id=u.series_id and t.series_revision=u.series_revision)) from content.series_units u where (u.asset_id,u.asset_revision)=${partOfRow} order by u.series_revision desc,u.series_id limit 1) as series
    from content.assets a join content.asset_revisions r on r.asset_id=a.id join content.discovery_revisions d on d.asset_id=r.asset_id and d.asset_revision=r.revision
    where a.status='admitted' and ${notUnderReview('r.asset_id', 'r.revision')} and ${isReadable('r.document_version')} and ${filter} order by r.asset_id,r.revision limit ${limit}`.execute(
      db,
    );
  return result.rows;
}
/**
 * The rows of one retrieval's lanes. `band` 0 is the person's unseen explanations (only with `unseenFirst`: the rows whose
 * unit is not among the met units) and 1 everything else, so with a list the unseen come first and the rest fill what is left.
 * The met units are one bound array parameter. `<> all` is measured faster than an `unnest` anti-join here: the lane's index
 * scan stops at its limit, so it probes only the rows it reads against the array.
 */
function laneRows(
  q: Parameters<ReadDiscoveryCandidates>[1],
  cursor: number,
  band: 0 | 1,
  metUnitIds: readonly string[] | undefined,
) {
  const topicIds = q.topicIds ?? [];
  const text = (q.text ?? '').trim();
  const current = sql`join content.assets a on a.id=r.asset_id and a.revision=r.revision`;
  const only = metUnitIds === undefined ? sql`` : sql`and r.explanation_unit_id <> all(${metUnitIds}::text[])`;
  const eligible = sql`a.status='admitted' and ${isReadable('r.document_version')} and ${notOrdered} and r.language=any(${q.languages}::text[]) and a.kind=any(${q.formats}::text[]) ${only}`;
  const topicLane = topicIds.length
    ? sql`union all
    (select asset_id,${sql.lit(band)} as band,0 as priority,min(role_rank) as role_rank,min(rot) as rot from (
      select r.asset_id,(t.role='supporting')::int as role_rank,${distance(sql`d.serve_rand`, cursor)} as rot
      from content.encounter_topics t join content.asset_revisions r on r.asset_id=t.asset_id and r.revision=t.asset_revision ${current}
      join content.discovery_revisions d on d.asset_id=r.asset_id and d.asset_revision=r.revision
      where ${eligible} and t.role in ('primary','supporting') and t.topic_id=any(${topicIds}::text[])) in_topics
     group by asset_id order by min(role_rank),min(rot) limit 40)`
    : sql``;
  const textLane = text
    ? sql`union all
    (select r.asset_id,${sql.lit(band)} as band,1 as priority,0 as role_rank,${distance(sql`d.serve_rand`, cursor)} as rot
      from content.discovery_revisions d join content.asset_revisions r on r.asset_id=d.asset_id and r.revision=d.asset_revision ${current}
      where ${eligible} and d.search_text@@plainto_tsquery('simple',${text}) order by rot limit 30)`
    : sql``;
  // Two index range scans, from the cursor to the end and from the start up to the cursor, so the lane stays cheap however
  // large the library is: neither walks more than the lane's share (with a condition, more rows are probed, each by an index).
  const generalLane = sql`
    (select asset_id,${sql.lit(band)} as band,2 as priority,0 as role_rank,rot from (
      (select r.asset_id,${distance(sql`d.serve_rand`, cursor)} as rot
        from content.discovery_revisions d join content.asset_revisions r on r.asset_id=d.asset_id and r.revision=d.asset_revision ${current}
        where d.serve_rand>=${cursor}::float8 and ${eligible} order by d.serve_rand limit 100)
      union all
      (select r.asset_id,${distance(sql`d.serve_rand`, cursor)} as rot
        from content.discovery_revisions d join content.asset_revisions r on r.asset_id=d.asset_id and r.revision=d.asset_revision ${current}
        where d.serve_rand<${cursor}::float8 and ${eligible} order by d.serve_rand limit 100)) wrapped
      order by rot limit 100)`;
  return sql`${generalLane} ${topicLane} ${textLane}`;
}

/**
 * The asset ids of one retrieval, in the order the candidates are read: the source's topics (primary before supporting,
 * never incidental), then text matches when the person typed text, then a rotating sample of the library. Each lane is
 * ordered by the stable random key of its revisions from the cursor, so no lane is the lowest asset ids. With `unseenFirst`
 * every lane is read twice, the unseen first and then without the list, and the unseen of every lane come before any other
 * explanation; `alwaysUnits` (the source's own unit, so its format twin is found) come before all of them.
 */
async function laneAssetIds(
  db: Kysely<Database>,
  q: Parameters<ReadDiscoveryCandidates>[1],
  metUnitIds: readonly string[] | undefined,
): Promise<string[]> {
  const cursor = rotationCursor(q.rotation);
  const always = q.alwaysUnits ?? [];
  const alwaysLane = always.length
    ? sql`union all
    (select r.asset_id,-1 as band,0 as priority,0 as role_rank,0::float8 as rot
      from content.asset_revisions r join content.assets a on a.id=r.asset_id and a.revision=r.revision
      where a.status='admitted' and ${isReadable('r.document_version')} and ${notOrdered} and r.language=any(${q.languages}::text[]) and a.kind=any(${q.formats}::text[])
        and r.explanation_unit_id=any(${always}::text[]) limit 4)`
    : sql``;
  const unseenBand = metUnitIds === undefined ? sql`` : sql`union all ${laneRows(q, cursor, 0, metUnitIds)}`;
  const ids = await sql<{ asset_id: string }>`select asset_id from (
    ${laneRows(q, cursor, 1, undefined)}
    ${unseenBand}
    ${alwaysLane}
  ) lanes group by asset_id order by min(band*100+priority*2+role_rank),min(rot),asset_id limit 100`.execute(db);
  return ids.rows.map((row) => row.asset_id);
}

export const readDiscoveryCandidates: ReadDiscoveryCandidates = async (scope, q) => {
  if (
    q.languages.length < 1 ||
    q.languages.length > 8 ||
    q.formats.length < 1 ||
    q.formats.length > 2 ||
    (q.topicIds?.length ?? 0) > DISCOVERY_MAX_TOPICS ||
    (q.text?.length ?? 0) > 2000 ||
    (q.rotation?.length ?? 0) > 160 ||
    (q.alwaysUnits?.length ?? 0) > 4 ||
    !Number.isSafeInteger(q.limit ?? 100) ||
    (q.limit ?? 100) < 1 ||
    (q.limit ?? 100) > 100
  )
    throw new Error('DISCOVERY_QUERY_INVALID');
  const metUnitIds = q.unseenFirst === undefined ? undefined : validateUnseenFirst(q.unseenFirst);
  const lanes = q.lanes === undefined ? undefined : validateDiscoveryLanes(q.lanes);
  const db = transactionOf(scope);
  const found =
    lanes === undefined
      ? (await laneAssetIds(db, q, metUnitIds)).map((assetId) => ({ assetId, lane: undefined }))
      : await laneAssetIdsOf(db, q, lanes, metUnitIds);
  const assetIds = found.map((entry) => entry.assetId);
  const laneOf = new Map(found.map((entry) => [entry.assetId, entry.lane]));
  if (!assetIds.length) return [];
  const current = await rows(db, sql`r.revision=a.revision and r.asset_id=any(${assetIds}::uuid[])`, 100);
  const factsOf = await documentFacts.ofRows(db, current);
  const offered = new Map<string, { readonly row: Row; readonly facts: DocumentFacts }>();
  for (const row of current) {
    const facts = factsOf(row);
    if (facts !== undefined && canRender(facts, q.capabilities)) offered.set(row.asset_id, { row, facts });
  }
  return assetIds
    .flatMap((assetId) => offered.get(assetId) ?? [])
    .slice(0, q.limit ?? 100)
    .map(({ row, facts }) => snapshot(row, facts, laneOf.get(row.asset_id)));
};
/** One exact admitted revision that the client can render, or nothing. */
async function exactRow(scope: Parameters<ReadExactEncounter>[0], q: Parameters<ReadExactEncounter>[1]) {
  const row = (
    await rows<Row & StoredDocument>(
      transactionOf(scope),
      sql`r.asset_id=${q.assetId}::uuid and r.revision=${q.assetRevision}`,
      1,
      sql`,r.document`,
    )
  )[0];
  if (!row) return undefined;
  const facts = documentFacts.ofStored(row);
  return canRender(facts, q.capabilities) ? { row, facts } : undefined;
}
export const readExactEncounter: ReadExactEncounter = async (scope, q) => {
  const found = await exactRow(scope, q);
  return found ? snapshot(found.row, found.facts) : undefined;
};

/** `readExactEncounter` of up to 100 revisions, in a number of statements that does not grow with them. */
export async function readExactEncounters(
  scope: Parameters<ReadExactEncounter>[0],
  refs: readonly EncounterRef[],
  capabilities: unknown,
): Promise<{
  /** What `readExactEncounter` gives for the revision, or the error it throws, when asked. */
  readonly encounter: (ref: EncounterRef) => EncounterSnapshot | undefined;
  /** The current Reels that share an explanation with one of the revisions. */
  readonly reels: readonly EncounterRef[];
}> {
  if (refs.length > 100) throw new Error('DISCOVERY_EXACT_LIMIT');
  const keyOf = (ref: EncounterRef) => ({ asset_id: ref.assetId, asset_revision: ref.assetRevision });
  if (refs.length === 0) return { encounter: () => undefined, reels: [] };
  const db = transactionOf(scope);
  const found = await rows(db, isOneOf(refs.map(keyOf)), 100);
  const factsOf = await documentFacts.ofRows(db, found);
  const byKey = new Map(found.map((row) => [revisionKey(row), row]));
  return {
    encounter: (ref) => {
      const row = byKey.get(revisionKey(keyOf(ref)));
      const facts = row && factsOf(row);
      return row && facts && canRender(facts, capabilities) ? snapshot(row, facts) : undefined;
    },
    reels: found.flatMap((row) => row.siblings.filter((sibling) => sibling.kind === 'reel')),
  };
}
/** The same read, with the cover taken from the document the row already holds. */
export const readOfferEncounter: ReadOfferEncounter = async (scope, q) => {
  const found = await exactRow(scope, q);
  if (!found) return undefined;
  const { row, facts } = found;
  const cover = row.kind === 'scroll' ? coverOfDocument(row.document) : undefined;
  return { encounter: snapshot(row, facts), ...(cover ? { cover } : {}) };
};
export const readOfferCovers: ReadOfferCovers = async (scope, refs) => {
  const keyOf = (ref: EncounterRef) => ({ asset_id: ref.assetId, asset_revision: ref.assetRevision });
  const stored =
    await sql<StoredDocument>`select r.asset_id,r.revision as asset_revision,a.kind,r.document from content.asset_revisions r
      join content.assets a on a.id=r.asset_id where a.kind='scroll' and ${isOneOf(refs.map(keyOf))}`.execute(
      transactionOf(scope),
    );
  const covers = new Map(stored.rows.map((row) => [revisionKey(row), coverOfDocument(row.document)]));
  return (ref) => covers.get(revisionKey(keyOf(ref)));
};
/** The topics of one revision, read on `db`: public catalogue data, so the same read serves a scope and the pool. */
async function topicsOf(db: Kysely<Database>, ref: EncounterRef): Promise<readonly TopicAttribution[]> {
  const result = await sql<{
    topicId: string;
    role: 'primary' | 'supporting' | 'incidental';
    weight: number;
  }>`select t.topic_id as "topicId",t.role,t.weight from content.encounter_topics t join content.assets a on a.id=t.asset_id and a.status='admitted' where t.asset_id=${ref.assetId}::uuid and t.asset_revision=${ref.assetRevision} and ${notUnderReview('t.asset_id', 't.asset_revision')} order by t.topic_id limit 17`.execute(
    db,
  );
  validateTopics(result.rows);
  return result.rows;
}
export const readEncounterTopics: ReadEncounterTopics = (scope, ref) => topicsOf(transactionOf(scope), ref);
export const readContinuations: ReadContinuations = async (scope, source) => {
  const result = await linksFrom(source).execute(transactionOf(scope));
  return result.rows.map((r) => ({
    linkId: r.id,
    revision: r.revision,
    source: { assetId: r.source_asset_id, assetRevision: r.source_asset_revision },
    target: { assetId: r.target_asset_id, assetRevision: r.target_asset_revision },
    direction: r.direction,
    relation: r.relation,
    strength: r.strength,
    authorityReference: r.authority_reference,
  }));
};
export const resolveContinuityLink: ResolveContinuityLink = async (scope, expected) =>
  (await readContinuations(scope, expected.source)).find(
    (l) =>
      l.linkId === expected.linkId &&
      l.target.assetId === expected.target.assetId &&
      l.target.assetRevision === expected.target.assetRevision &&
      (expected.revision === undefined || l.revision === expected.revision),
  );
async function savedMetadata(scope: Parameters<ReadSavedMetadata>[0], refs: Parameters<ReadSavedMetadata>[1]) {
  if (refs.length > 100) throw new Error('SAVED_METADATA_LIMIT');
  if (!refs.length) return [];
  const result = await sql<{
    assetId: string;
    assetRevision: number;
    status: string | null;
    current: number | null;
    kind: 'reel' | 'scroll' | null;
    title: string | null;
    summary: string | null;
    language: string | null;
  }>`
    select x."assetId",x."assetRevision",a.status,a.revision as current,a.kind,r.title,d.summary,r.language
    from jsonb_to_recordset(${JSON.stringify(refs)}::jsonb) as x("assetId" uuid,"assetRevision" integer)
    left join content.assets a on a.id=x."assetId" left join content.asset_revisions r on r.asset_id=x."assetId" and r.revision=x."assetRevision" and ${notUnderReview('r.asset_id', 'r.revision')}
    left join content.discovery_revisions d on d.asset_id=r.asset_id and d.asset_revision=r.revision`.execute(
    transactionOf(scope),
  );
  return refs.map((ref) => {
    const row = result.rows.find((r) => r.assetId === ref.assetId && r.assetRevision === ref.assetRevision);
    const available =
      row?.status === 'admitted' &&
      row.title !== null &&
      row.language !== null &&
      row.summary !== null &&
      row.kind !== null;
    return {
      ref,
      kind: row?.kind ?? null,
      availability: !available
        ? ('withdrawn' as const)
        : row.current !== ref.assetRevision
          ? ('corrected' as const)
          : ('available' as const),
      ...(available
        ? { metadata: { kind: row.kind!, title: row.title!, summary: row.summary!, language: row.language! } }
        : {}),
      ...(available && row.current !== null && row.current !== ref.assetRevision
        ? { currentAssetRevision: row.current }
        : {}),
    };
  });
}

/** Legacy hydration retains its original wire-independent shape. */
export const readSavedMetadata: ReadSavedMetadata = async (scope, refs) =>
  (await savedMetadata(scope, refs)).map((row) => ({
    ref: row.ref,
    availability: row.availability,
    ...(row.metadata ? { metadata: row.metadata } : {}),
    ...(row.currentAssetRevision !== undefined ? { currentAssetRevision: row.currentAssetRevision } : {}),
  }));
export const readSavedPageMetadata: ReadSavedPageMetadata = async (scope, refs) =>
  (await savedMetadata(scope, refs)).map((row) => {
    if (row.kind !== 'reel' && row.kind !== 'scroll') throw new Error('SAVED_PAGE_KIND_UNAVAILABLE');
    return { ...row, kind: row.kind };
  });

/** Backend attribution read after owned encounter lineage is validated; admission is checked separately for opening. */
export const readEncounterAttribution: ReadEncounterAttribution = async (scope, ref) => {
  const result = await sql<{
    explanation_unit_id: string;
    document_sha256: string;
    facets: string[];
    attribution_version: string;
    topics: EncounterSnapshot['topics'];
  }>`select r.explanation_unit_id,r.document_sha256,d.facets,d.attribution_version,
    coalesce((select jsonb_agg(jsonb_build_object('topicId',t.topic_id,'role',t.role,'weight',t.weight) order by t.topic_id) from content.encounter_topics t where t.asset_id=r.asset_id and t.asset_revision=r.revision),'[]') as topics
    from content.asset_revisions r join content.discovery_revisions d on d.asset_id=r.asset_id and d.asset_revision=r.revision where r.asset_id=${ref.assetId}::uuid and r.revision=${ref.assetRevision} and ${notUnderReview('r.asset_id', 'r.revision')}`.execute(
    transactionOf(scope),
  );
  const r = result.rows[0];
  if (!r) return undefined;
  validateTopics(r.topics);
  return {
    explanationUnitId: r.explanation_unit_id,
    facets: r.facets,
    topics: r.topics,
    attributionVersion: r.attribution_version,
    catalogWatermark: createHash('sha256')
      .update(
        JSON.stringify([
          r.document_sha256,
          r.attribution_version,
          r.facets,
          r.topics.map((t) => [t.topicId, t.role, t.weight]),
        ]),
      )
      .digest('hex'),
  };
};

/** See `ReadPlayLevel`. One row by its key; the review gate hides what it holds, like every exact read. */
export const readPlayLevel: ReadPlayLevel = async (scope, ref) => {
  const { rows: found } = await sql`select 1 from content.asset_revisions r join content.assets a on a.id=r.asset_id
    where r.asset_id=${ref.assetId}::uuid and r.revision=${ref.assetRevision} and a.kind='scroll' and ${notUnderReview('r.asset_id', 'r.revision')}`.execute(
    transactionOf(scope),
  );
  return found.length === 0 ? 'plain' : 'stage';
};

export { rotationCursor };
