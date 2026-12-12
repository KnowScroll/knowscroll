import type { WriteRoomJob } from '../events.js';
import type { Match } from './match.js';
import type { LifecycleRules, PersonRef } from './ports.js';
import type { ProposedGroup } from '../domain/grouping.js';

/** Counts of one night, for logs. No person, no topic, no reason. */
export interface NightlyResult {
  /** People the pool held. */
  readonly considered: number;
  /** People who no longer qualified when their own scope checked them. */
  readonly dropped: number;
  /** Groups the match proposed. */
  readonly proposed: number;
  /** Rooms queued to be written: at most `KS_MATCHMAKER_ROOMS_PER_NIGHT`, and none where the world has no room writer. */
  readonly queued: number;
}

/** Worker consumer of the scheduled `matchmaker.match`: the match, then one `matchmaker.write-room` for each of the first groups. */
export type Nightly = () => Promise<NightlyResult>;

export interface NightlyPorts {
  readonly match: Match;
  /**
   * Queues these jobs in one transaction. Each carries the ID it must have, so a pass that runs twice in one night, or a retry,
   * queues no job twice: a night has `roomsPerNight` places and no more.
   */
  queue(jobs: readonly { readonly id: string; readonly job: WriteRoomJob }[]): Promise<void>;
  /** The world has a room writer (`KS_REASONING_ROOM_ENABLED`): without one a group stays a proposal. */
  readonly writing: boolean;
  readonly rules: () => LifecycleRules;
  readonly idFor: (name: string) => string;
  readonly now: () => Date;
}

/** A group's own ID: the same people on the same topic the same night are the same group. */
export const groupIdOf = (idFor: NightlyPorts['idFor'], date: string, group: ProposedGroup): string =>
  idFor(`matchmaker.group:${date}:${group.topic.kind}:${group.topic.id}:${[...group.accountIds].sort().join(',')}`);

/** The job that writes a room for one group: the group's own ID, its topic and its people (IDs only). */
export function writeJobOf(
  groupId: string,
  group: ProposedGroup,
  people: ReadonlyMap<string, PersonRef>,
): WriteRoomJob | undefined {
  const members = group.accountIds.map((accountId) => people.get(accountId));
  if (members.some((member) => member === undefined)) return undefined;
  return { v: 1, groupId, topic: group.topic, members: members as PersonRef[] };
}

/**
 * The nightly pass (v6 5.3): it groups people, then queues a room to be written for each of the first `roomsPerNight` groups, because
 * a room that never opens still costs the writer's call. The groups come in the match's own fixed order, so the same inputs choose the
 * same rooms; the rest are grouped again tomorrow. Job IDs follow from the night's date and a place from 1 to the limit, so a second
 * pass the same night adds nothing.
 */
export function makeNightly(p: NightlyPorts): Nightly {
  return async () => {
    const result = await p.match();
    const { roomsPerNight } = p.rules();
    const date = p.now().toISOString().slice(0, 10);
    const jobs = p.writing
      ? result.groups.slice(0, roomsPerNight).flatMap((group, place) => {
          const job = writeJobOf(groupIdOf(p.idFor, date, group), group, result.people);
          return job === undefined ? [] : [{ id: p.idFor(`matchmaker.write-place:${date}:${String(place)}`), job }];
        })
      : [];
    if (jobs.length > 0) await p.queue(jobs);
    return {
      considered: result.considered,
      dropped: result.dropped,
      proposed: result.groups.length,
      queued: jobs.length,
    };
  };
}
