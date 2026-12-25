/** When the reads of the map disagree with each other: what the session reads again, after which pause, and when it stops. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  disposeHarnesses,
  harness,
  loadedIds,
  skyWorld,
  systemId,
  type Call,
  type Handler,
  type SkyWorld,
} from './test-support/sky-fixture';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  disposeHarnesses();
  vi.useRealTimers();
});

const about = (call: Call) => (call.body['selection'] as { systemId?: string } | undefined)?.systemId;
const isChunk = (call: Call) => call.path.endsWith('/chunks/read');
/** The refusal of a chunk whose manifest is no longer the newest one. */
function stale(reply: unknown) {
  const { chunk: _chunk, ...fields } = reply as Record<string, unknown>;
  return { ...fields, status: 'unavailable', reason: 'stale_manifest' };
}

/**
 * A session on a fake clock, with the second of every read of the sky and of each system's places. `takes` is how many
 * seconds the server needs for an answer. No real time passes: between two steps only the event loop turns.
 */
function clocked(world: SkyWorld, handler?: Handler, takes: (call: Call) => number = () => 0) {
  const from = Date.now();
  const now = () => (Date.now() - from) / 1000;
  const skyAt: number[] = [];
  const placesAt = new Map<string, number[]>();
  let answers: { readonly at: number; readonly send: () => void }[] = [];
  const h = harness(world, async (call, fallback) => {
    // Tries without a pause would never let a timer run: end them, so that the test fails instead of hanging.
    if (h.calls.length > 300) throw new Error('reads without end');
    if (call.path.endsWith('/sky/read')) skyAt.push(now());
    const id = about(call);
    if (call.path.endsWith('/geography/read') && id) placesAt.set(id, [...(placesAt.get(id) ?? []), now()]);
    const at = now() + takes(call);
    if (at > now()) await new Promise<void>((send) => answers.push({ at, send }));
    return handler ? handler(call, fallback) : fallback();
  });
  const s = h.make();
  /** Lets every read that is due now finish, without moving the clock. A read needs no more than one turn of the loop. */
  const quiet = async () => {
    for (let still = 0; still < 3;) {
      const calls = h.calls.length;
      vi.advanceTimersByTime(0);
      await new Promise((resolve) => setImmediate(resolve));
      still = h.calls.length === calls ? still + 1 : 0;
    }
  };
  /** Moves the clock on in steps of a tenth of a second, or in one step when nothing is due any more. */
  const pass = async (seconds: number) => {
    await quiet();
    for (let left = Math.round(seconds * 10); left > 0;) {
      const steps = vi.getTimerCount() === 0 && answers.length === 0 ? left : 1;
      vi.advanceTimersByTime(steps * 100);
      left -= steps;
      const due = answers.filter((answer) => answer.at <= now());
      answers = answers.filter((answer) => answer.at > now());
      for (const answer of due) answer.send();
      await quiet();
    }
  };
  return { h, s, skyAt, places: (id: string) => placesAt.get(id) ?? [], quiet, pass };
}

const [bad, good, other] = [systemId(1), systemId(2), systemId(3)] as const;
const refuses =
  (when: () => boolean): Handler =>
  (call, fallback) =>
    isChunk(call) && about(call) === bad && when() ? stale(fallback()) : fallback();

describe('a system whose read keeps disagreeing with the map', () => {
  it('is tried again at once, then after 1, 2 and 4 seconds, and then given up', async () => {
    const t = clocked(
      skyWorld(40),
      refuses(() => true),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.quiet();
    await t.pass(60);
    expect(t.places(bad)).toEqual([0, 0, 1, 3, 7]);
    // Each new try comes after a new read of the sky; the first is the session's own.
    expect(t.skyAt).toEqual([0, 0, 1, 3, 7]);
    expect(t.s.getState()).toMatchObject({ status: 'ready', failedSystemIds: [bad] });
  });

  it('does not keep a small map from being drawn for ever', async () => {
    const t = clocked(skyWorld(3), (call, fallback) => {
      const whole = isChunk(call) && about(call) === undefined;
      return whole || (isChunk(call) && about(call) === bad) ? stale(fallback()) : fallback();
    });
    t.s.start();
    await t.pass(60);
    expect(t.s.getState()).toMatchObject({ status: 'ready', failedSystemIds: [bad] });
    expect([...loadedIds(t.s)].sort()).toEqual([systemId(0), good]);
    expect(t.places(bad)).toEqual([0, 0, 1, 3, 7]);
  });

  it('stays given up when its last read ends while the sky is being read', async () => {
    const slow = systemId(1);
    const t = clocked(
      skyWorld(2),
      (call, fallback) => (isChunk(call) ? stale(fallback()) : fallback()),
      (call) => (about(call) === slow ? 1.2 : 1),
    );
    t.s.start();
    await t.pass(120);
    expect(t.s.getState()).toMatchObject({ status: 'ready', failedSystemIds: [systemId(0), slow] });
    expect(t.skyAt).toHaveLength(5);
  });

  it('does not hold up another system while it waits', async () => {
    const t = clocked(
      skyWorld(40),
      refuses(() => true),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.quiet();
    t.s.want([bad, good]);
    await t.quiet();
    expect(loadedIds(t.s)).toEqual([good]);
    expect(t.places(good)).toEqual([0]);
  });

  it('is tried at once again by a refresh, which ends when the system is given up', async () => {
    const t = clocked(
      skyWorld(40),
      refuses(() => true),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.pass(20);
    let ended = false;
    void t.s.refresh().then(() => {
      ended = true;
    });
    await t.pass(6);
    expect(ended).toBe(false);
    await t.pass(20);
    expect(ended).toBe(true);
    expect(t.places(bad).slice(5)).toEqual([20, 20, 21, 23, 27]);
  });

  it('starts the pauses anew once the reads agree', async () => {
    let refused = bad;
    const t = clocked(skyWorld(40), (call, fallback) =>
      isChunk(call) && about(call) === refused ? stale(fallback()) : fallback(),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.pass(2);
    refused = good;
    await t.pass(8);
    expect(loadedIds(t.s)).toEqual([bad]);
    expect(t.places(bad)).toEqual([0, 0, 1, 3]);
    // The next disagreement, of another system, is the first of its own.
    t.s.want([bad, good]);
    await t.pass(20);
    expect(t.places(good)).toEqual([10, 10, 11, 13, 17]);
  });

  it('starts the pauses anew when a refresh comes in the middle of one', async () => {
    const t = clocked(
      skyWorld(40),
      refuses(() => true),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.pass(0.5);
    void t.s.refresh();
    await t.pass(20);
    expect(t.places(bad)).toEqual([0, 0, 0.5, 0.5, 1.5, 3.5, 7.5]);
    expect(t.skyAt).toEqual([0, 0, 0.5, 0.5, 1.5, 3.5, 7.5]);
  });

  it('is not tried while the session is paused', async () => {
    const t = clocked(
      skyWorld(40),
      refuses(() => true),
    );
    t.s.start();
    await t.quiet();
    t.s.want([bad]);
    await t.quiet();
    t.s.pause();
    const before = t.h.calls.length;
    await t.pass(20);
    expect(t.h.calls).toHaveLength(before);
    t.s.resume();
    await t.quiet();
    expect(t.places(bad)).toEqual([0, 0, 20, 20]);
  });
});

describe('a read that is newer than the sky', () => {
  it('has the sky of a small map read again', async () => {
    const world = skyWorld(3);
    let changed = false;
    const t = clocked(world, (call, fallback) => {
      if (call.path.endsWith('/geography/read') && !changed) {
        changed = true;
        world.w.touch(1, 'Renamed');
      }
      return fallback();
    });
    t.s.start();
    await t.pass(10);
    const { status, sky } = t.s.getState();
    expect(status).toBe('ready');
    expect(sky?.sceneRevision).toBe(21);
    expect(sky?.systems.find((entry) => entry.descriptor.objectId === bad)?.descriptor.label).toBe('Renamed');
    expect(t.skyAt).toEqual([0, 0]);
  });

  it('is not forgotten when another system has used up the tries', async () => {
    const world = skyWorld(40);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const t = clocked(world, async (call, fallback) => {
      if (call.path.endsWith('/manifest/read') && about(call) === other) await held;
      return isChunk(call) && about(call) === bad ? stale(fallback()) : fallback();
    });
    t.s.start();
    await t.quiet();
    t.s.want([bad, other]);
    await t.pass(10);
    expect(t.s.getState().failedSystemIds).toEqual([bad]);
    world.w.sceneRevision += 1;
    release();
    await t.pass(10);
    expect(loadedIds(t.s)).toEqual([other]);
    expect(t.s.getState().sky?.sceneRevision).toBe(21);
    expect(t.skyAt).toEqual([0, 0, 1, 3, 7, 14]);
  });
});
