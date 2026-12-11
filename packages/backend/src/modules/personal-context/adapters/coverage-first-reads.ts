import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { ReadFacetFirstReads } from '../public.js';

/** The width of one trusted read: a consumer passes these units to it as probes. */
const MAX_UNITS = 100;

/**
 * The units a person read under one facet, in the order they first read them (see `ReadFacetFirstReads`, #977).
 * `coverage_supports` holds one row per support key however many exposures reference it, so the units of a facet are its keys, a
 * handful. Each unit is dated by the earliest activation among the references that hold any of its keys: the legacy references and
 * the recording ones, read as the migration that added `last_activated_at` read them. A re-read adds a reference and so a later
 * time, never an earlier one, so a unit keeps its place however often it is read again. Reads this person's rows only (universe
 * and epoch are on every predicate) and writes nothing. Candidate discovery: the trusted read still decides what the reading proved.
 */
export const readFacetFirstReads: ReadFacetFirstReads = async (scope, query) => {
  if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > MAX_UNITS)
    throw new Error('PERSONAL_COVERAGE_FIRST_READS_QUERY');
  const u = scope.authority.universeId,
    e = scope.authority.privacyEpoch;
  const rows = await sql<{ unit: string; first_at: Date | null }>`
    with units as (
      select distinct explanation_unit_id as unit from personal_context.coverage_supports
      where universe_id = ${u}::uuid and privacy_epoch = ${e} and topic_id = ${query.topicId} and facet_id = ${query.facetId}),
    dated as (
      select reference.explanation_unit_id as unit, (contribution.payload ->> 'activatedAt')::timestamptz as at
      from personal_context.coverage_references reference
      join personal_context.coverage_contributions contribution
        on contribution.universe_id = reference.universe_id and contribution.privacy_epoch = reference.privacy_epoch
        and contribution.exposure_id = reference.exposure_id
      where reference.universe_id = ${u}::uuid and reference.privacy_epoch = ${e}
        and reference.topic_id = ${query.topicId} and reference.facet_id = ${query.facetId}
      union all
      select reference.explanation_unit_id, (coalesce(head.coverage, legacy.payload) ->> 'activatedAt')::timestamptz
      from personal_context.recording_coverage_references reference
      left join personal_context.recording_segment_heads head
        on reference.source_kind = 'segment' and head.universe_id = reference.universe_id
        and head.exposure_id = reference.exposure_id and head.recording_generation = reference.source_segment_generation
      left join personal_context.coverage_contributions legacy
        on reference.source_kind = 'legacy' and legacy.universe_id = reference.universe_id
        and legacy.privacy_epoch = reference.privacy_epoch and legacy.exposure_id = reference.exposure_id
      where reference.universe_id = ${u}::uuid and reference.privacy_epoch = ${e}
        and reference.topic_id = ${query.topicId} and reference.facet_id = ${query.facetId})
    select units.unit, min(dated.at) as first_at
    from units left join dated on dated.unit = units.unit
    group by units.unit
    order by first_at asc nulls last, units.unit
    limit ${query.limit}`.execute(transactionOf(scope));
  return rows.rows.map((row) => ({
    explanationUnitId: row.unit,
    firstActivatedAt: row.first_at === null ? null : row.first_at.toISOString(),
  }));
};
