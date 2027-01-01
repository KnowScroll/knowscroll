import { READ_STANDING_NOW } from '@knowscroll/backend/modules/access';
import { READ_ACCOUNT_ADDRESS } from '@knowscroll/backend/modules/identity';
import { operatorProviders } from '@knowscroll/backend/modules/operator/nest-providers';
import { DATABASE } from '../tokens.js';

/**
 * Operator wiring for the API composition root: the panels and journey use cases over the application database role, and the check
 * of who may open the operator screens (admins, and `KS_OPERATOR_ACCOUNTS`) and the panel of feature control (admins).
 */
export function operatorWiring(operatorAccounts: readonly string[]) {
  return operatorProviders({
    database: DATABASE,
    readAccountAddress: READ_ACCOUNT_ADDRESS,
    readStanding: READ_STANDING_NOW,
    operatorAccounts,
  });
}
