import type { EnqueueJob } from '../../../infrastructure/jobs/index.js';
import { stableUuid } from '../../../infrastructure/ids/index.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { reelFeedQueue } from '../events.js';

/**
 * Queues a turn of the Reel queue's feed (`rooms.reel-feed`) in the caller's open transaction, once for each minute: every ask of that minute
 * names the same job, and the schedule looks again each minute whatever happens here.
 */
export async function enqueueReelFeed(
  enqueue: EnqueueJob | undefined,
  scope: PersonalScopeTx,
  now: Date,
): Promise<void> {
  if (enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
  await enqueue(
    scope,
    reelFeedQueue,
    { v: 1 },
    { jobId: stableUuid(`rooms-reel-feed:${String(Math.floor(now.getTime() / 60_000))}`), duplicate: 'ignore' },
  );
}
