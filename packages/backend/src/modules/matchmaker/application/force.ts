import { ForceRoomJobSchema, type WriteRoomJob } from '../events.js';
import type { Match } from './match.js';
import { writeJobOf } from './nightly.js';

/** What a forced room came to. A word for the operator; never a person. */
export type ForceOutcome = 'queued' | 'no_group' | 'not_writing';

/** Worker consumer of `matchmaker.force-room`. */
export type ForceRoom = (job: unknown) => Promise<{ readonly outcome: ForceOutcome }>;

export interface ForcePorts {
  readonly match: Match;
  /** Queues one job to write the room, with no limit of the night. */
  queue(job: WriteRoomJob): Promise<void>;
  readonly writing: boolean;
  /** A fresh ID: a forced room is a new group each time it is asked for. */
  newId(): string;
}

/**
 * Makes one room now for the accounts an operator named (dev, stage, ci and local only; the operator command refuses live). They go
 * through the same match as every night, narrowed to these accounts, so each must be opted in, hold a claimed profile, record, have
 * room for another engine room, and must not be blocked with one another or all friends; only the closeness ranking and the nightly
 * limit are skipped. One group that holds every account named is queued for the room writer; anything else queues nothing.
 */
export function makeForceRoom(p: ForcePorts): ForceRoom {
  return async (input) => {
    const { accountIds } = ForceRoomJobSchema.parse(input);
    if (!p.writing) return { outcome: 'not_writing' };
    const result = await p.match({ only: accountIds });
    const named = new Set(accountIds);
    const group = result.groups.find(
      (candidate) => candidate.accountIds.every((id) => named.has(id)) && candidate.accountIds.length === named.size,
    );
    if (group === undefined) return { outcome: 'no_group' };
    const job = writeJobOf(p.newId(), group, result.people);
    if (job === undefined) return { outcome: 'no_group' };
    await p.queue(job);
    return { outcome: 'queued' };
  };
}
