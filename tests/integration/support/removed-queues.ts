import type { createBoss } from '@knowscroll/backend/infrastructure/jobs';

/** Two queues that no code declares any more. A database from before still holds them, with the jobs they had on that day. */
const REMOVED = ['scenarios.suggest-draft', 'scenarios.write-answer'] as const;

/** Leaves a job of this universe in each of them, and one that was given up. */
export async function leaveJobsInRemovedQueues(boss: ReturnType<typeof createBoss>, universeId: string): Promise<void> {
  for (const queue of REMOVED)
    for (const name of [queue, `${queue}.dead`]) {
      if ((await boss.getQueue(name)) === null) await boss.createQueue(name, { policy: 'standard' });
      await boss.send(name, { v: 1, universeId });
    }
}
