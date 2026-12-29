import type { PgBoss } from 'pg-boss';
import { describe, expect, it, vi } from 'vitest';
import { SCROLL_PRODUCTION_V4_VERSION } from '../production/topics.js';
import { makeEnqueueScrollProduction } from './enqueue-production.js';

describe('sending a production job', () => {
  it('names the version that makes a Scroll, and each take is a job of its own', async () => {
    const send = vi.fn((_name: string, _payload: unknown, _options: unknown) => Promise.resolve('job-id'));
    const enqueue = makeEnqueueScrollProduction({ send } as unknown as PgBoss);
    expect(await enqueue('seasons', 1)).toBe('queued');
    expect(await enqueue('seasons', 2, 5)).toBe('queued');
    const job = (take: number) => ({ v: 1, recipe: 'seasons', policyVersion: SCROLL_PRODUCTION_V4_VERSION, take });
    const singletonKey = (take: number) => `seasons:${SCROLL_PRODUCTION_V4_VERSION}:${String(take)}`;
    expect(send.mock.calls).toEqual([
      ['content.produce-scroll', job(1), { singletonKey: singletonKey(1), priority: 0 }],
      ['content.produce-scroll', job(2), { singletonKey: singletonKey(2), priority: 5 }],
    ]);
  });
});
