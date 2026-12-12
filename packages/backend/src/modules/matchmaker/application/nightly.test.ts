import { describe, expect, it } from 'vitest';
import type { WriteRoomJob } from '../events.js';
import type { ProposedGroup } from '../domain/grouping.js';
import { makeNightly, groupIdOf, type NightlyPorts } from './nightly.js';
import type { LifecycleRules, PersonRef } from './ports.js';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const rules: LifecycleRules = {
  minGroup: 4,
  maxGroup: 8,
  maxEngineRooms: 3,
  openAt: 2,
  inviteDays: 3,
  roomsPerNight: 2,
  restingDeleteDays: 60,
};
const people = new Map<string, PersonRef>(
  Array.from({ length: 12 }, (_, at): [string, PersonRef] => [
    id(at + 1),
    { universeId: id(100 + at), privacyEpoch: 1, accountId: id(at + 1), recordingGeneration: 1 },
  ]),
);
const group = (topic: string, from: number): ProposedGroup => ({
  topic: { kind: 'planet', id: topic },
  accountIds: [from, from + 1, from + 2, from + 3].map(id),
});
const idFor = (name: string) =>
  `00000000-0000-4000-8000-${[...name]
    .reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) % 0xffffffffffff, 7)
    .toString(16)
    .padStart(12, '0')}`;

function nightly(groups: readonly ProposedGroup[], options: { writing?: boolean } = {}) {
  const queued: { id: string; job: WriteRoomJob }[] = [];
  const ports: NightlyPorts = {
    match: () => Promise.resolve({ considered: 12, visits: 12, dropped: 1, groups, people }),
    queue: (jobs) => {
      queued.push(...jobs);
      return Promise.resolve();
    },
    writing: options.writing ?? true,
    rules: () => rules,
    idFor,
    now: () => new Date('2026-12-12T21:30:00Z'),
  };
  return { run: makeNightly(ports), queued };
}

describe('the nightly pass', () => {
  it('queues a room for each of the first groups up to the night’s limit, and no more', async () => {
    const world = nightly([group('earth.seasons', 1), group('earth.tides', 5), group('space.stars', 9)]);
    expect(await world.run()).toEqual({ considered: 12, dropped: 1, proposed: 3, queued: 2 });
    expect(world.queued.map((entry) => entry.job.topic.id)).toEqual(['earth.seasons', 'earth.tides']);
    expect(world.queued[0]!.job).toMatchObject({
      v: 1,
      members: [{ accountId: id(1), universeId: id(100) }, {}, {}, {}],
    });
  });

  it('gives each place of the night one job ID, so a second pass the same night queues the same jobs', async () => {
    const first = nightly([group('earth.seasons', 1), group('earth.tides', 5)]);
    const second = nightly([group('earth.seasons', 1), group('earth.tides', 5)]);
    await first.run();
    await second.run();
    expect(second.queued.map((entry) => entry.id)).toEqual(first.queued.map((entry) => entry.id));
    expect(new Set(first.queued.map((entry) => entry.id)).size).toBe(2);
  });

  it('names a group by the night, its topic and its people, whatever order they are listed in', () => {
    const forward = groupIdOf(idFor, '2026-12-12', group('earth.seasons', 1));
    const backward = groupIdOf(idFor, '2026-12-12', {
      ...group('earth.seasons', 1),
      accountIds: group('earth.seasons', 1).accountIds.toReversed(),
    });
    expect(forward).toBe(backward);
    expect(groupIdOf(idFor, '2026-12-13', group('earth.seasons', 1))).not.toBe(forward);
  });

  it('only proposes, and queues nothing, where the world has no room writer', async () => {
    const world = nightly([group('earth.seasons', 1)], { writing: false });
    expect(await world.run()).toMatchObject({ proposed: 1, queued: 0 });
    expect(world.queued).toEqual([]);
  });
});
