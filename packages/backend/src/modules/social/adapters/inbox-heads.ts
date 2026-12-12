import type { Transaction } from 'kysely';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { notifyInboxChanged } from '../../../infrastructure/notices/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { InboxChange } from '../application/conversation-ports.js';
import type { TellInboxes } from '../public.js';

/**
 * Bumps each account's inbox revision and queues its live hint, in canonical account order so two
 * transactions touching the same accounts can never take the heads crosswise. The hint is
 * delivered after commit and dropped on rollback; it carries the person's own universe ID and
 * the new revision, nothing else.
 */
export async function bumpInboxHeads(
  trx: Transaction<Database>,
  changes: readonly InboxChange[],
  newEventId: () => string,
): Promise<void> {
  for (const change of [...changes].sort((a, b) => (a.accountId < b.accountId ? -1 : 1))) {
    const head = await trx
      .insertInto('social.inbox_heads')
      .values({ account_id: change.accountId, revision: 1 })
      .onConflict((conflict) =>
        conflict.column('account_id').doUpdateSet((eb) => ({ revision: eb('social.inbox_heads.revision', '+', 1) })),
      )
      .returning('revision')
      .executeTakeFirstOrThrow();
    await notifyInboxChanged(trx, {
      universeId: change.universeId,
      revision: Number(head.revision),
      eventId: newEventId(),
    });
  }
}

/**
 * Tells accounts' inboxes in the caller's own open transaction: the port other modules use (see `TellInboxes`). It reads each
 * account's active universe, because the hint is addressed to that universe, and bumps the heads in canonical account order.
 */
export const tellInboxes: TellInboxes = async (scope, accountIds) => {
  if (accountIds.length === 0) return;
  const trx = transactionOf(scope);
  const universes = await trx
    .selectFrom('identity.universes')
    .select(['account_id', 'id'])
    .where('account_id', 'in', [...accountIds])
    .where('status', '=', 'active')
    .execute();
  await bumpInboxHeads(
    trx,
    universes.map((universe) => ({ accountId: universe.account_id, universeId: universe.id })),
    uuidv7,
  );
};
