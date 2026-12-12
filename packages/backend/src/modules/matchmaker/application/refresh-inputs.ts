import { RefreshInputsJobSchema } from '../events.js';
import { inputsOf } from '../domain/inputs.js';
import { SWEEP } from '../domain/schedule.js';
import type { RefreshPorts, SweepPorts } from './ports.js';

/**
 * What a refresh did. Codes for logs, never a person's data.
 * - `refreshed`: the person's inputs were rewritten from their own map.
 * - `not_current`: the universe, epoch, account or recording generation no longer holds; nothing was written.
 * - `paused`: their reading is not being recorded. Nothing new is kept; only the time of the next look moves a day on.
 * - `not_opted_in`: the person turned matching off since the sweep; nothing was written.
 * - `unreadable`: their map could not be read now (too large, or not consistent yet); what was kept stays and the next look is an hour on.
 */
export type RefreshOutcome = 'refreshed' | 'not_current' | 'paused' | 'not_opted_in' | 'unreadable';

/** Worker consumer of `matchmaker.refresh-inputs`. */
export type RefreshInputs = (job: unknown) => Promise<RefreshOutcome>;

/** Worker consumer of the scheduled `matchmaker.sweep-inputs`. */
export type SweepInputs = () => Promise<{ readonly handedOver: number }>;

/**
 * Copies what matching may read of one opted-in person from their own Geography into Matchmaker's own table.
 *
 * Authority: it enters the person's personal scope as the system actor `matchmaker.refresh` and rechecks the account, the epoch
 * and the recording generation the sweep saw. While recording is paused or has moved on, it refuses and keeps nothing new: what
 * Geography holds is read only while recording is on, so matching never learns of reading done while it was off. It reads the map
 * through Geography's public read and nothing else, and only for a person who is opted in.
 *
 * Side effects: the person's `matchmaker.inputs` row is replaced, the topics of the engine rooms they left or were removed from are
 * remembered for good (`matchmaker.avoided_topics`), and their next look is set 20 hours on, in one transaction. Safe
 * to run twice or late: the second run writes the same keys.
 */
export function makeRefreshInputs(p: RefreshPorts): RefreshInputs {
  return async (input) => {
    const job = RefreshInputsJobSchema.parse(input);
    const entered = await p.withScope(
      {
        universeId: job.universeId,
        privacyEpoch: job.privacyEpoch,
        actor: { kind: 'system', purpose: 'matchmaker.refresh' },
      },
      async (scope): Promise<RefreshOutcome> => {
        const own = await p.fenceOwn(scope);
        if (own.kind !== 'active') return 'not_current';
        const gate = await p.fenceRecording(scope, job.recordingGeneration);
        if (gate.kind === 'paused') {
          // Only the schedule moves: nothing of the person's reading is read or kept.
          await p.store.scheduleCheck(scope, new Date(p.now().getTime() + SWEEP.pausedRetryMs));
          return 'paused';
        }
        if (gate.kind !== 'recording') return 'not_current';
        const optIn = await p.store.readOptIn(scope);
        if (optIn?.enabled !== true) return 'not_opted_in';
        const map = await p.readGeography(scope);
        if (map.kind !== 'read') {
          await p.store.scheduleCheck(scope, new Date(p.now().getTime() + SWEEP.unreadableRetryMs));
          return 'unreadable';
        }
        const now = p.now();
        await p.store.writeInputs(scope, inputsOf(map.input.objects), now);
        // Matching remembers the topics of rooms the person left or was removed from, in its own table, because the room that says so
        // is purged some time after it rests. This is also where lifted cooldowns are forgotten.
        const standing = await p.readEngineStanding(scope, own.owner.accountId);
        await p.store.noteAvoided(
          scope,
          standing.left.map((topic) => ({ topic, liftsAt: null })),
          now,
        );
        await p.store.scheduleCheck(scope, new Date(now.getTime() + SWEEP.refreshEveryMs));
        return 'refreshed';
      },
    );
    return entered.kind === 'entered' ? entered.value : 'not_current';
  };
}

/**
 * Scheduled pass: pages of one indexed query each for the opted-in people whose inputs are due, up to `SWEEP.pagesPerPass` pages.
 * It reads no map and calls no model; the refresh does the work for each universe. It writes only each looked-at person's own
 * next look.
 */
export function makeSweepInputs(p: SweepPorts): SweepInputs {
  return async () => {
    let handedOver = 0;
    for (let page = 0; page < SWEEP.pagesPerPass; page++) {
      const now = p.now();
      const result = await p.store.handOverDue({
        now,
        limit: SWEEP.batch,
        leaseUntil: new Date(now.getTime() + SWEEP.leaseMs),
        parkUntil: new Date(now.getTime() + SWEEP.parkMs),
      });
      handedOver += result.handedOver;
      if (result.looked < SWEEP.batch) break;
    }
    return { handedOver };
  };
}
