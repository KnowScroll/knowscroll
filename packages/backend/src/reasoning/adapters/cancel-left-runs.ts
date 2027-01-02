import { sql } from 'kysely';
import { productionTransactionOf } from '../../infrastructure/postgres/production-scope.js';
import type { CancelLeftRuns } from '../application/production.js';

/** Under the current generation only, like every other closing: a run of an earlier one is settled by its own rules. */
export const cancelLeftRuns: CancelLeftRuns = async (scope, bundlePrefix) => {
  const { scopeId, generation } = scope.authority;
  const cancelled = await sql`
    update reasoning.production_runs run
    set state = 'cancelled', fence = fence + 1, closed_at = now(), updated_at = now()
    where run.scope_id = ${scopeId} and run.generation = ${generation} and run.state = 'admitted'
      and starts_with(run.context_bundle_ref, ${bundlePrefix})
      and not exists (
        select 1 from reasoning.production_attempts attempt
        where attempt.scope_id = run.scope_id and attempt.run_id = run.id
          and attempt.state in ('reserved', 'dispatched', 'unknown'))`.execute(productionTransactionOf(scope));
  return Number(cancelled.numAffectedRows ?? 0n);
};
