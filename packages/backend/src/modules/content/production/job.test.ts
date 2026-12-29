import { describe, expect, it, vi } from 'vitest';
import { makeRunScrollProduction, type ProduceScroll } from './job.js';
import { produceScrollJob, produceScrollQueue, PRODUCE_SCROLL_CLAIM_SECONDS } from './events.js';
import { MAX_TAKES_PER_RECIPE } from './topics.js';

const delivery = { signal: new AbortController().signal };

/** A producer that fails the test if it is ever asked to produce: the job under test must end before it. */
const neverProduces = () => vi.fn<ProduceScroll>(() => Promise.reject(new Error('CI: nothing may be produced')));

describe('the production job of a recipe', () => {
  it('makes a story of it, and goes on with the take the job names', async () => {
    const produce = vi.fn<ProduceScroll>(() => Promise.resolve({ outcome: 'published' } as never));
    const run = makeRunScrollProduction(produce, { makesStories: true });
    expect(await run(produceScrollJob('exoplanet-kinds', 2), delivery)).toMatchObject({ kind: 'finished' });
    expect(produce).toHaveBeenCalledExactlyOnceWith('exoplanet-kinds', false, delivery.signal, true, 2);
  });

  it('is skipped where the process holds nothing that makes a story (D-526)', async () => {
    const run = makeRunScrollProduction(neverProduces(), { makesStories: false });
    expect(await run(produceScrollJob('exoplanet-kinds'), delivery)).toEqual({
      kind: 'skipped',
      reason: 'writer_unavailable',
    });
  });

  it('is skipped when it was sent under another production version, or names no recipe', async () => {
    const run = makeRunScrollProduction(neverProduces(), { makesStories: true });
    const older = { ...produceScrollJob('exoplanet-kinds'), policyVersion: 'scroll-production-v3.v9' };
    expect(await run(older, delivery)).toEqual({ kind: 'skipped', reason: 'policy_version' });
    const order = produceScrollJob(`order-${'a'.repeat(32)}`);
    expect(await run(order, delivery)).toEqual({ kind: 'skipped', reason: 'unknown_recipe' });
  });
});

describe('how much one recipe may cost', () => {
  it('allows three takes of a recipe per version, so paid production cannot loop (D-197)', () => {
    expect(MAX_TAKES_PER_RECIPE).toBe(3);
  });

  it('gives a story six hours, and notices within minutes that the worker which makes it is gone (D-526)', () => {
    expect(produceScrollQueue.policy).toMatchObject({ expireInSeconds: 6 * 3600, heartbeatSeconds: 120 });
    // Eighty questions is a story with many repairs. If each took three minutes, the claim still holds.
    expect(PRODUCE_SCROLL_CLAIM_SECONDS).toBeGreaterThan(80 * 3 * 60);
    // pg-boss keeps no claim longer than a day.
    expect(PRODUCE_SCROLL_CLAIM_SECONDS).toBeLessThan(24 * 3600);
  });
});
