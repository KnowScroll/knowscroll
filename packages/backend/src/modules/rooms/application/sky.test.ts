import { describe, expect, it } from 'vitest';
import type { RoomLock, RoomPorts } from './ports.js';
import { awardStar } from './sky.js';

/** Ports that fail the test when touched: a refused act must stop before it reads or writes anything. */
const untouchedPorts = new Proxy({} as RoomPorts, {
  get(_target, name) {
    throw new Error(`a refused star act touched the port ${String(name)}`);
  },
});

describe('awarding a star', () => {
  it('refuses an act of a removed feature at run time, before it touches any port', async () => {
    const lock = {} as RoomLock;
    const now = new Date('2026-12-11T10:00:00Z');
    for (const removed of ['daily_solved', 'launch_finished']) {
      await expect(
        // @ts-expect-error a removed act does not typecheck either
        awardStar(untouchedPorts, lock, 'earth.seasons', removed, 'a0000000-0000-4000-8000-000000000001', now),
      ).rejects.toThrow(/does not earn a star/);
    }
  });
});
