import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

/** What the pass found: the universes that hold such a place, the places, and how many it made due (in a dry run, how many it would). */
export interface NamesMarked {
  readonly universes: number;
  readonly places: number;
  readonly marked: number;
}

/**
 * The operator's one pass for names stored before a place was only ever called by its catalogue name (D-477). It finds the
 * factual places whose label is not the name they were stored with (`labels[0]`, the catalogue name when they were written)
 * and, unless it is a dry run, makes each due now by setting its own `quiet_check_at`, the scheduling time the quiet sweep reads. The sweep then hands
 * the place to a settle, which puts the name right by the rules: no model, no run, and no wait for the person's next reading.
 * It writes that one column only, never a label, a revision or a delta; the settle does those under the person's own lock and
 * authority. A place already due or leased is counted but not moved. Running it twice marks nothing new once the settles
 * have run. Reads and writes across universes by ID only.
 */
export async function markNamesDue(
  db: Kysely<Database>,
  options: { readonly universeId?: string; readonly dryRun: boolean },
): Promise<NamesMarked> {
  const universe = options.universeId === undefined ? sql`` : sql`and o.universe_id = ${options.universeId}::uuid`;
  const wrong = sql`select o.universe_id, o.id, o.quiet_check_at
    from geography.objects o
    join identity.universes u on u.id = o.universe_id and u.privacy_epoch = o.privacy_epoch
    where o.semantic_key like '%:factual'
      and o.payload->>'label' is distinct from o.payload->'labels'->>0 ${universe}`;
  if (options.dryRun) {
    const row = (
      await sql<{ universes: number; places: number; marked: number }>`select
          count(distinct universe_id)::int as universes, count(*)::int as places,
          count(*) filter (where quiet_check_at is null or quiet_check_at > now())::int as marked
        from (${wrong}) wrong`.execute(db)
    ).rows[0]!;
    return row;
  }
  const row = (
    await sql<{ universes: number; places: number; marked: number }>`with wrong as (${wrong}),
      moved as (
        update geography.objects o set quiet_check_at = now()
        from wrong w
        where o.universe_id = w.universe_id and o.id = w.id
          and (w.quiet_check_at is null or w.quiet_check_at > now())
        returning o.universe_id)
      select (select count(distinct universe_id)::int from wrong) as universes,
        (select count(*)::int from wrong) as places, (select count(*)::int from moved) as marked`.execute(db)
  ).rows[0]!;
  return row;
}
