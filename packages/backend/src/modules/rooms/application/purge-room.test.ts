import { describe, expect, it, vi } from 'vitest';
import {
  PURGE_BATCH_SIZE,
  PURGE_STEPS,
  SWEEP_ROOMS_PER_RUN,
  makePurgeRoom,
  makeSweepDeletedRooms,
  type PurgeRoomStore,
  type PurgeState,
  type PurgeStep,
  type SweepDeletedRoomsStore,
  type SweepMark,
} from './purge-room.js';

const roomId = '0192f0a0-0001-7000-8000-000000000001';

/** A store that holds `rows` of each step and says what it was asked, in order. */
function store(state: PurgeState, rows: Partial<Record<PurgeStep, number>> = {}) {
  const left = { ...rows };
  const asked: string[] = [];
  const fake: PurgeRoomStore = {
    stateOf: () => Promise.resolve(state),
    removeBatch: (_room, step, limit) => {
      asked.push(step);
      const have = left[step] ?? 0;
      const take = Math.min(have, limit);
      left[step] = have - take;
      return Promise.resolve(take);
    },
    removeRoom: () => {
      asked.push('room');
      return Promise.resolve(true);
    },
  };
  return { fake, asked, left };
}

describe('the order a deleted room’s rows go in', () => {
  it('puts every row before the rows it points at, and the room itself last', () => {
    const at = (step: PurgeStep) => PURGE_STEPS.indexOf(step);
    // A reaction, a mention, a mark of Useful and a snippet point at a message; a vote, a read mark and a debate at a discussion.
    for (const child of ['reactions', 'mentions', 'useful_marks', 'snippets'] as const)
      expect(at(child)).toBeLessThan(at('messages'));
    for (const child of ['post_votes', 'discussion_reads', 'debate_votes', 'debates', 'typing_holds'] as const)
      expect(at(child)).toBeLessThan(at('discussions'));
    expect(at('debate_votes')).toBeLessThan(at('debates'));
    // The memory points at a turn, a turn at a message, a topic at the message it was started from.
    expect(at('memory')).toBeLessThan(at('turns'));
    expect(at('turns')).toBeLessThan(at('messages'));
    expect(at('origins')).toBeLessThan(at('messages'));
    // A request for a Reel points at the message it was asked about, and at its discussion and room (migration 0152).
    expect(at('reel_requests')).toBeLessThan(at('messages'));
    expect(at('messages')).toBeLessThan(at('discussions'));
    expect(at('constellation_votes')).toBeLessThan(at('constellations'));
    expect(at('watch_viewers')).toBeLessThan(at('watch_sessions'));
    // Every set of rows is named once.
    expect(new Set(PURGE_STEPS).size).toBe(PURGE_STEPS.length);
  });
});

describe('purging a deleted room', () => {
  it('runs every step in order, in batches until a batch is not full, and deletes the room last', async () => {
    const { fake, asked, left } = store('deleted', { messages: PURGE_BATCH_SIZE * 2 + 3, members: 4 });
    const logEvent = vi.fn();
    const result = await makePurgeRoom({ store: fake, logEvent })({ v: 1, roomId });
    expect(result.removed).toBe(PURGE_BATCH_SIZE * 2 + 3 + 4 + 1);
    expect(left.messages).toBe(0);
    expect(left.members).toBe(0);
    // The messages took three batches, the last of them short; every other step asked once.
    expect(asked.filter((step) => step === 'messages')).toHaveLength(3);
    expect(asked.at(-1)).toBe('room');
    const firstOfEach = [...new Set(asked.filter((step) => step !== 'room'))];
    expect(firstOfEach).toEqual([...PURGE_STEPS]);
    expect(logEvent).toHaveBeenCalledWith('rooms.room_purged', { count: PURGE_BATCH_SIZE * 2 + 3 + 4 + 1 });
  });

  it('asks for a batch of the size it was given', async () => {
    const { fake, asked } = store('deleted', { messages: 11 });
    await makePurgeRoom({ store: fake, logEvent: vi.fn(), batchSize: 5 })({ v: 1, roomId });
    expect(asked.filter((step) => step === 'messages')).toHaveLength(3);
  });

  it('does nothing for a room that is not deleted, or is not there', async () => {
    for (const state of ['live', 'gone'] as const) {
      const { fake, asked } = store(state, { messages: 10 });
      expect(await makePurgeRoom({ store: fake, logEvent: vi.fn() })({ v: 1, roomId })).toEqual({ removed: 0 });
      expect(asked).toEqual([]);
    }
  });
});

describe('the sweep of deleted rooms', () => {
  const mark = (roomId: string): SweepMark => ({ deletedAt: '2026-12-01 08:00:00+00', roomId });

  it('hands over at most a run’s worth, and says nothing when there is nothing', async () => {
    const handOver = vi
      .fn<SweepDeletedRoomsStore['handOver']>()
      .mockResolvedValueOnce({ count: 3, last: mark('c') })
      .mockResolvedValueOnce({ count: 0, last: undefined });
    const logEvent = vi.fn();
    const sweep = makeSweepDeletedRooms({ store: { handOver }, logEvent });
    expect(await sweep()).toEqual({ handedOver: 3 });
    expect(handOver).toHaveBeenCalledWith(SWEEP_ROOMS_PER_RUN, undefined);
    expect(logEvent).toHaveBeenCalledWith('rooms.deleted_rooms_swept', { count: 3 });
    logEvent.mockClear();
    expect(await sweep()).toEqual({ handedOver: 0 });
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('goes on from where the last run stopped, so a room that cannot finish never holds the later ones back, and starts again when the store has nothing more', async () => {
    const handOver = vi
      .fn<SweepDeletedRoomsStore['handOver']>()
      .mockResolvedValueOnce({ count: SWEEP_ROOMS_PER_RUN, last: mark('hundredth') })
      .mockResolvedValueOnce({ count: 1, last: mark('hundred-and-first') })
      .mockResolvedValueOnce({ count: 0, last: undefined })
      .mockResolvedValueOnce({ count: 2, last: mark('second') });
    const sweep = makeSweepDeletedRooms({ store: { handOver }, logEvent: vi.fn() });
    for (let run = 0; run < 4; run += 1) await sweep();
    expect(handOver.mock.calls.map(([, after]) => after?.roomId)).toEqual([
      undefined,
      'hundredth',
      'hundred-and-first',
      undefined,
    ]);
  });
});
