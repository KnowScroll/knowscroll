import type { Kysely } from 'kysely';
import type { Database } from '../../infrastructure/postgres/index.js';
import { decideReservation, type BudgetCap } from '../domain/budgets.js';
import type { ProductionAuthority, WithProductionScope } from '../application/production.js';
import { makeProductionAttemptLedger } from './postgres-production-ledger.js';

/**
 * Whether a role of shared production could send one more question of this size now: every cap of the day has room for it, and the role has not
 * failed too often today. It reserves nothing. The question itself is admitted again when it is asked, so an answer that is out of date costs
 * nothing.
 */
export function makeProductionHasRoom(deps: {
  readonly db: Kysely<Database>;
  readonly withScope: WithProductionScope;
  readonly authority: ProductionAuthority;
  readonly caps: { readonly global: BudgetCap; readonly role: BudgetCap; readonly scope: BudgetCap };
}) {
  const ledger = makeProductionAttemptLedger(deps.db);
  return async (roleId: string, tokens: number): Promise<boolean> => {
    const read = await deps.withScope(deps.authority, async (scope) => {
      const decision = decideReservation(deps.caps, await ledger.budgetUsage(scope, roleId), tokens);
      return decision.kind === 'within' && (await ledger.canStartRun(scope, roleId));
    });
    return read.kind === 'entered' && read.value;
  };
}
