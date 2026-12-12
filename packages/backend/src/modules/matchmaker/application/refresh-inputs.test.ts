import { describe, expect, it } from 'vitest';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type { MatchInputs, MapObject } from '../domain/inputs.js';
import { makeRefreshInputs, makeSweepInputs } from './refresh-inputs.js';
import type { MatchmakerStore, OptInRow, RefreshPorts, SweepInputsStore } from './ports.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const NOW = new Date('2026-12-12T08:00:00.000Z');
const HOUR = 3_600_000;
const job = { v: 1, universeId: id(2), privacyEpoch: 3, recordingGeneration: 5 };
const optedIn: OptInRow = { enabled: true, notifyMatch: true, changedAt: NOW, nextCheckAt: NOW };

const object = (kind: MapObject['kind'], meaningId: string, truthStatus: MapObject['truthStatus'] = 'factual') => ({
  id: id(100),
  kind,
  truthStatus,
  meaningId,
  parent: { id: id(101) },
});

interface Fake {
  readonly ports: RefreshPorts;
  readonly actors: PersonalAuthority['actor'][];
  readonly written: MatchInputs[];
  readonly scheduled: Date[];
  readonly mapReads: { count: number };
  /** What was noted as avoided for good, for each refresh. */
  readonly noted: { topic: { kind: 'planet' | 'system'; id: string }; liftsAt: Date | null }[][];
  /** The accounts whose engine standing was read. */
  readonly standingReads: string[];
}

function fake(
  options: {
    recording?: 'recording' | 'paused' | 'stale' | 'unavailable';
    optIn?: OptInRow | undefined;
    active?: boolean;
    map?: 'read' | 'unavailable' | 'refused';
    objects?: readonly ReturnType<typeof object>[];
    left?: { kind: 'planet' | 'system'; id: string }[];
  } = {},
): Fake {
  const actors: PersonalAuthority['actor'][] = [];
  const written: MatchInputs[] = [];
  const scheduled: Date[] = [];
  const mapReads = { count: 0 };
  const noted: Fake['noted'] = [];
  const standingReads: string[] = [];
  const store = {
    readOptIn: () => Promise.resolve('optIn' in options ? options.optIn : optedIn),
    writeInputs: (_scope: PersonalScopeTx, inputs: MatchInputs) => {
      written.push(inputs);
      return Promise.resolve();
    },
    scheduleCheck: (_scope: PersonalScopeTx, at: Date) => {
      scheduled.push(at);
      return Promise.resolve();
    },
    noteAvoided: (_scope: PersonalScopeTx, notes: Fake['noted'][number]) => {
      noted.push([...notes]);
      return Promise.resolve();
    },
  } as unknown as MatchmakerStore;
  const ports: RefreshPorts = {
    withScope: (authority, work) => {
      actors.push(authority.actor);
      return work({ authority } as unknown as PersonalScopeTx).then((value) => ({ kind: 'entered' as const, value }));
    },
    fenceOwn: () =>
      Promise.resolve(
        options.active === false
          ? { kind: 'unavailable' as const }
          : { kind: 'active' as const, owner: { accountId: id(1), universeId: id(2), privacyEpoch: 3 } },
      ),
    fenceRecording: () => {
      const kind = options.recording ?? 'recording';
      return Promise.resolve(
        kind === 'recording'
          ? { kind, scope: {} as never }
          : kind === 'paused' || kind === 'stale'
            ? { kind, currentGeneration: 5 }
            : { kind },
      );
    },
    readEngineStanding: (_scope, accountId) => {
      standingReads.push(accountId);
      return Promise.resolve({ engineRooms: 0, topics: options.left ?? [], left: options.left ?? [] });
    },
    readGeography: () => {
      mapReads.count += 1;
      const kind = options.map ?? 'read';
      if (kind === 'refused') return Promise.resolve({ kind: 'refused' });
      if (kind === 'unavailable')
        return Promise.resolve({
          kind: 'unavailable',
          reason: 'limit',
          geography: { revision: 1, structureRevision: 1, activityRevision: 1 },
          personalRevision: 1,
        });
      return Promise.resolve({
        kind: 'read',
        input: { objects: options.objects ?? [] } as never,
      });
    },
    store,
    now: () => NOW,
  };
  return { ports, actors, written, scheduled, mapReads, noted, standingReads };
}

describe('refreshing what matching reads of one person (v6 5.3)', () => {
  it('copies the library topics of their formed planets and stars, and sets the next look 20 hours on', async () => {
    const f = fake({
      objects: [object('planet', 'space.black-holes'), object('star', 'space'), object('planet', 'earth.oceans')],
    });
    expect(await makeRefreshInputs(f.ports)(job)).toBe('refreshed');
    expect(f.written).toEqual([{ planetKeys: ['earth.oceans', 'space.black-holes'], systemKeys: ['space'] }]);
    expect(f.scheduled).toEqual([new Date(NOW.getTime() + 20 * HOUR)]);
  });

  it('remembers for good the topics of the engine rooms the person left or was removed from, in matching’s own table', async () => {
    const f = fake({
      left: [
        { kind: 'planet', id: 'earth.tides' },
        { kind: 'system', id: 'space' },
      ],
    });
    expect(await makeRefreshInputs(f.ports)(job)).toBe('refreshed');
    expect(f.standingReads).toEqual([id(1)]);
    expect(f.noted).toEqual([
      [
        { topic: { kind: 'planet', id: 'earth.tides' }, liftsAt: null },
        { topic: { kind: 'system', id: 'space' }, liftsAt: null },
      ],
    ]);
    // With nothing left, the same call only forgets the cooldowns that lifted.
    const none = fake();
    await makeRefreshInputs(none.ports)(job);
    expect(none.noted).toEqual([[]]);
  });

  it('reads no rooms and notes nothing while recording is paused or the person is off', async () => {
    for (const options of [{ recording: 'paused' as const }, { optIn: undefined }, { map: 'unavailable' as const }]) {
      const f = fake(options);
      await makeRefreshInputs(f.ports)(job);
      expect(f.standingReads).toEqual([]);
      expect(f.noted).toEqual([]);
    }
  });

  it('acts as the system actor matchmaker.refresh for the universe and epoch the sweep saw', async () => {
    const f = fake();
    await makeRefreshInputs(f.ports)(job);
    expect(f.actors).toEqual([{ kind: 'system', purpose: 'matchmaker.refresh' }]);
  });

  it('refuses while recording is paused, reads nothing, keeps nothing new and only moves the next look a day on', async () => {
    const f = fake({ recording: 'paused', objects: [object('planet', 'a.b')] });
    expect(await makeRefreshInputs(f.ports)(job)).toBe('paused');
    expect(f.mapReads.count).toBe(0);
    expect(f.written).toEqual([]);
    expect(f.scheduled).toEqual([new Date(NOW.getTime() + 24 * HOUR)]);
  });

  it.each(['stale', 'unavailable'] as const)('writes nothing when the recording fence says %s', async (recording) => {
    const f = fake({ recording });
    expect(await makeRefreshInputs(f.ports)(job)).toBe('not_current');
    expect(f.mapReads.count).toBe(0);
    expect(f.written).toEqual([]);
    expect(f.scheduled).toEqual([]);
  });

  it('writes nothing for an account or universe that is no longer current', async () => {
    const f = fake({ active: false });
    expect(await makeRefreshInputs(f.ports)(job)).toBe('not_current');
    expect(f.written).toEqual([]);
  });

  it('writes nothing for a person who turned matching off since the sweep', async () => {
    for (const optIn of [undefined, { ...optedIn, enabled: false }]) {
      const f = fake({ optIn });
      expect(await makeRefreshInputs(f.ports)(job)).toBe('not_opted_in');
      expect(f.mapReads.count).toBe(0);
      expect(f.written).toEqual([]);
    }
  });

  it('keeps what it had and looks again in an hour when the map cannot be read', async () => {
    for (const map of ['unavailable', 'refused'] as const) {
      const f = fake({ map });
      expect(await makeRefreshInputs(f.ports)(job)).toBe('unreadable');
      expect(f.written).toEqual([]);
      expect(f.scheduled).toEqual([new Date(NOW.getTime() + HOUR)]);
    }
  });

  it('does not keep what a person imagined', async () => {
    const f = fake({ objects: [object('planet', 'a.b', 'hypothetical'), object('star', 'a', 'hypothetical')] });
    await makeRefreshInputs(f.ports)(job);
    expect(f.written).toEqual([{ planetKeys: [], systemKeys: [] }]);
  });

  it('refuses a job that is not the contract', async () => {
    await expect(makeRefreshInputs(fake().ports)({ ...job, extra: 1 })).rejects.toThrow();
    await expect(makeRefreshInputs(fake().ports)({ ...job, recordingGeneration: 0 })).rejects.toThrow();
  });
});

describe('the sweep of due inputs', () => {
  function sweepFake(pages: readonly { looked: number; handedOver: number }[]) {
    const calls: Parameters<SweepInputsStore['handOverDue']>[0][] = [];
    const store: SweepInputsStore = {
      handOverDue: (input) => {
        calls.push(input);
        return Promise.resolve(pages[calls.length - 1] ?? { looked: 0, handedOver: 0 });
      },
    };
    return { calls, sweep: makeSweepInputs({ now: () => NOW, store }) };
  }

  it('takes one page when it finds fewer people than a page holds, and leases for a short while and parks for a day', async () => {
    const f = sweepFake([{ looked: 3, handedOver: 2 }]);
    expect(await f.sweep()).toEqual({ handedOver: 2 });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({
      now: NOW,
      leaseUntil: new Date(NOW.getTime() + 30 * 60_000),
      parkUntil: new Date(NOW.getTime() + 24 * HOUR),
    });
  });

  it('takes another page while the last was full, and stops at the first that is not', async () => {
    const batch = 200;
    const f = sweepFake([
      { looked: batch, handedOver: 150 },
      { looked: batch, handedOver: 100 },
      { looked: 5, handedOver: 5 },
    ]);
    expect(await f.sweep()).toEqual({ handedOver: 255 });
    expect(f.calls).toHaveLength(3);
  });
});
