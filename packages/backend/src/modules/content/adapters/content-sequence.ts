import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { ContentRef, ContentSequence, ReadContentSequence, ReadSeriesTotal, SequenceUnit } from '../public.js';

/** See `ReadSeriesTotal`: the count of the series revision's admitted units, read in the caller's transaction. */
export const readSeriesTotal: ReadSeriesTotal = async (scope, series) => {
  const row = await transactionOf(scope)
    .selectFrom('content.series_units')
    .select((builder) => builder.fn.countAll<string>().as('total'))
    .where('series_id', '=', series.seriesId)
    .where('series_revision', '=', series.seriesRevision)
    .executeTakeFirst();
  const total = Number(row?.total ?? 0);
  return total > 0 ? total : undefined;
};

const isFormat = (kind: string): kind is SequenceUnit['kind'] => kind === 'reel' || kind === 'scroll';

/** A root that exists: its format, and the series it is read in (none when it is in no declared series). */
interface RootRow {
  /** 1-based place of the root in the request. */
  ordinal: string;
  kind: string;
  series_id: string | null;
  series_revision: number | null;
}

type SeriesUnits = Extract<ContentSequence, { kind: 'series' }>['units'];

const seriesKey = (seriesId: string, seriesRevision: number) => JSON.stringify([seriesId, seriesRevision]);

/**
 * Each root's format and series. When a revision is in several series, the latest series revision wins,
 * then the smaller series id, so the answer is stable. A root whose asset does not exist has no row.
 */
async function readRoots(scope: PersonalScopeTx, roots: readonly ContentRef[]): Promise<readonly RootRow[]> {
  const result = await sql<RootRow>`
    select root.ordinal, asset.kind, membership.series_id, membership.series_revision
    from unnest(${roots.map((root) => root.assetId)}::uuid[], ${roots.map((root) => root.assetRevision)}::int[])
      with ordinality as root(asset_id, asset_revision, ordinal)
    join content.assets as asset on asset.id = root.asset_id
    left join lateral (
      select unit.series_id, unit.series_revision
      from content.series_units as unit
      where unit.asset_id = root.asset_id and unit.asset_revision = root.asset_revision
      order by unit.series_revision desc, unit.series_id asc
      limit 1
    ) as membership on true`.execute(transactionOf(scope));
  return result.rows;
}

/** The units of each series, by part. A series holds at most 99 (`part` is 1 to 99 and unique in it). */
async function readUnits(scope: PersonalScopeTx, rows: readonly RootRow[]): Promise<Map<string, SeriesUnits>> {
  const wanted = new Map(
    rows.flatMap((row) =>
      row.series_id === null || row.series_revision === null
        ? []
        : [[seriesKey(row.series_id, row.series_revision), [row.series_id, row.series_revision] as const]],
    ),
  );
  if (wanted.size === 0) return new Map();
  const units = await transactionOf(scope)
    .selectFrom('content.series_units as unit')
    .innerJoin('content.assets as asset', 'asset.id', 'unit.asset_id')
    .select([
      'unit.series_id',
      'unit.series_revision',
      'unit.part',
      'unit.asset_id',
      'unit.asset_revision',
      'asset.kind',
    ])
    .where((where) =>
      where.or(
        [...wanted.values()].map(([seriesId, seriesRevision]) =>
          where.and([where('unit.series_id', '=', seriesId), where('unit.series_revision', '=', seriesRevision)]),
        ),
      ),
    )
    .orderBy('unit.part', 'asc')
    .execute();
  const found = new Map<string, SeriesUnits[number][]>([...wanted.keys()].map((key) => [key, []]));
  for (const unit of units)
    if (isFormat(unit.kind))
      found
        .get(seriesKey(unit.series_id, unit.series_revision))
        ?.push({ part: unit.part, assetId: unit.asset_id, assetRevision: unit.asset_revision, kind: unit.kind });
  return found;
}

/**
 * `ReadContentSequence` for many roots: each root's answer, in the order asked, in at most two statements
 * however many there are.
 */
async function readContentSequences(
  scope: PersonalScopeTx,
  roots: readonly ContentRef[],
): Promise<readonly (ContentSequence | undefined)[]> {
  if (roots.length === 0) return [];
  const rows = await readRoots(scope, roots);
  const units = await readUnits(scope, rows);
  const byOrdinal = new Map(rows.map((row) => [Number(row.ordinal), row]));
  return roots.map((root, index): ContentSequence | undefined => {
    const row = byOrdinal.get(index + 1);
    if (row === undefined || !isFormat(row.kind)) return undefined;
    if (row.series_id === null || row.series_revision === null)
      return { kind: 'single', unit: { ...root, kind: row.kind } };
    return {
      kind: 'series',
      seriesId: row.series_id,
      seriesRevision: row.series_revision,
      units: units.get(seriesKey(row.series_id, row.series_revision)) ?? [],
    };
  });
}

/**
 * See `ReadContentSequence`. A revision in no declared series is a sequence of one. `many` is the same
 * answer for a whole list of roots at once.
 */
export const readContentSequence: ReadContentSequence & { readonly many: typeof readContentSequences } = Object.assign(
  async (scope: PersonalScopeTx, root: ContentRef) => (await readContentSequences(scope, [root]))[0],
  { many: readContentSequences },
);
