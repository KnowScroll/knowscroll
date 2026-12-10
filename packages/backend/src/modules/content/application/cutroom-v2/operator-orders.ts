import type { ReelOrders } from '@knowscroll/contracts';

/**
 * The operator page of cutroom-v2 Reel orders (#913, #906): the orders and every attempt the ledger kept, newest first. Read-only.
 * The API composition root binds it with the operator check; a call for an account that is not an operator, or in a world that
 * has no operator tools, answers `not_found`, so the page's existence never leaks.
 */
export interface OperatorReelOrders {
  list(
    accountId: string,
  ): Promise<{ readonly kind: 'listed'; readonly orders: ReelOrders } | { readonly kind: 'not_operator' }>;
}
