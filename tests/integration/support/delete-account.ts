import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { eraseCurrentAccount } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import type { TestDatabase } from './database.js';
import type { FixturePerson } from './fixtures.js';

/** The person's account, deleted the way the product deletes it. */
export async function deleteAccount(database: TestDatabase<Database>, person: Pick<FixturePerson, 'authority'>) {
  const boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
  await boss.start();
  try {
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    const receiptId = randomUUID();
    expect((await deleting.request(person.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
  } finally {
    await boss.stop({ graceful: false });
  }
}
