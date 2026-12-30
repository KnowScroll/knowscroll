import { describe, expect, it } from 'vitest';
import type { AccessState } from '../domain/state.js';
import { FRESH_FOR_MS, RENEW_AFTER_MS, makeStandingCache } from './standing-cache.js';
import type { ReadOn } from '../../identity/public.js';

const anybody = '0199a000-0000-7000-8000-00000000000a';
const pool = { pool: true } as const;
const inTransaction = { scope: {} } as ReadOn;

/** Tables whose answer and speed a test decides. */
function tables() {
  const state = { revision: 1, talk: true };
  const asked = { state: 0, revision: 0, one: 0 };
  let clock = 0;
  let gate: Promise<void> = Promise.resolve();
  const current = (): AccessState => ({
    revision: state.revision,
    features: new Map([
      ['talk', { everybody: state.talk, others: 'hidden', mark: 'undecided', since: new Date(0), groups: new Set() }],
    ]),
    groups: new Map(),
  });
  const cache = makeStandingCache({
    async readState() {
      asked.state += 1;
      const read = current();
      await gate;
      return read;
    },
    readRevision() {
      asked.revision += 1;
      return Promise.resolve(state.revision);
    },
    readOne() {
      asked.one += 1;
      throw new Error('read in the transaction');
    },
    now: () => clock,
  });
  return {
    asked,
    cache,
    talk: async () => (await cache.read(anybody, pool)).features.talk,
    save(talk: boolean) {
      state.talk = talk;
      state.revision += 1;
    },
    pass: (ms: number) => {
      clock += ms;
    },
    hold() {
      let open!: () => void;
      gate = new Promise((resolve) => {
        open = resolve;
      });
      return open;
    },
  };
}

describe('the answers one API process keeps', () => {
  it('reads the tables once for requests that arrive together, and nothing while it is fresh', async () => {
    const t = tables();
    expect(await Promise.all([t.talk(), t.talk(), t.talk()])).toEqual(['on', 'on', 'on']);
    t.pass(RENEW_AFTER_MS - 1);
    await t.talk();
    expect(t.asked).toEqual({ state: 1, revision: 0, one: 0 });
  });

  it('then asks one small question, and reads the tables again only when something was saved', async () => {
    const t = tables();
    await t.talk();
    t.pass(FRESH_FOR_MS);
    await Promise.all([t.talk(), t.talk()]);
    expect(t.asked).toEqual({ state: 1, revision: 1, one: 0 });
    t.save(false);
    t.pass(FRESH_FOR_MS);
    expect(await t.talk()).toBe('hidden');
    expect(t.asked).toEqual({ state: 2, revision: 2, one: 0 });
  });

  it('never asks inside a transaction in a normal flow: the request renewed the picture before it opened one', async () => {
    const t = tables();
    const asked: number[] = [];
    // A request every 1.6 s, whose transaction reads the picture 900 ms after the request came.
    for (let request = 0; request < 40; request += 1) {
      await t.talk();
      t.pass(900);
      await t.cache.read(anybody, inTransaction);
      t.pass(700);
      asked.push(t.asked.revision);
    }
    expect(t.asked).toMatchObject({ state: 1, one: 0 });
    // And no request asked more than one small question.
    for (const [index, total] of asked.entries()) expect(total - (asked[index - 1] ?? 0)).toBeLessThanOrEqual(1);
    // A transaction that comes without a request finds no picture that is good enough, and asks for its own person.
    t.pass(FRESH_FOR_MS);
    await expect(t.cache.read(anybody, inTransaction)).rejects.toThrow('read in the transaction');
  });

  it('answers with a save at once when it is told, also when a read was under way', async () => {
    const t = tables();
    const open = t.hold();
    const before = t.talk();
    t.save(false);
    t.cache.forget();
    const after = t.talk();
    open();
    expect(await before).toBe('on');
    expect(await after).toBe('hidden');
    expect(await t.talk()).toBe('hidden');
    expect(t.asked.state).toBe(2);
  });

  it('fails when the tables cannot be read, and asks again for the next request', async () => {
    let broken = true;
    const cache = makeStandingCache({
      readState: () =>
        broken
          ? Promise.reject(new Error('unreadable'))
          : Promise.resolve({ revision: 1, features: new Map(), groups: new Map() }),
      readRevision: () => Promise.resolve(1),
      readOne: () => Promise.reject(new Error('unused')),
      now: () => 0,
    });
    await expect(cache.read(anybody, pool)).rejects.toThrow('unreadable');
    broken = false;
    expect((await cache.read(anybody, pool)).features.talk).toBe('hidden');
  });
});
