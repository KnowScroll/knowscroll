import { sharedTransactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { PickStore } from '../application/thread-ports.js';

/** The stored picks of a thread's calls (migration 0083), which only the leaving of their owner still touches. */
export const pickStore: PickStore = {
  async removeOf(lock, accountId) {
    await sharedTransactionOf(lock.shared)
      .deleteFrom('social.thread_calls')
      .where('thread_id', '=', lock.threadId)
      .where('account_id', '=', accountId)
      .execute();
  },
};
