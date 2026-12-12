import type { EnqueueJob } from '../../../infrastructure/jobs/index.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { sceneDueQueue, type SceneDueJob } from '../events.js';
import { stableUuid } from '../../../infrastructure/ids/index.js';

/** Queues the look at whether a scene or a welcome begins (`rooms.scene-due`), once for each room and two-minute slot. */
export async function enqueueSceneDue(
  enqueue: EnqueueJob | undefined,
  scope: PersonalScopeTx,
  job: SceneDueJob,
): Promise<void> {
  if (enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
  await enqueue(scope, sceneDueQueue, job, {
    // One look for each room and slot of two minutes: every beat of every member in that slot asks for the same job.
    jobId: stableUuid(`rooms-scene-due:${job.roomId}:${String(job.slot)}`),
    duplicate: 'ignore',
  });
}
