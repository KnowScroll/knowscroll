import { releaseQueues } from '@knowscroll/backend/job-queues';
import { describe, expect, it } from 'vitest';
import { declaredQueuesFor } from './queues.js';

describe('the queues the migrate command declares', () => {
  const briefGap = (pageSearch: boolean) =>
    declaredQueuesFor(pageSearch).find((queue) => queue.name === 'supply.brief-gap');

  it('are the release’s queues, with the claim they have always had, for a world that does not search the web', () => {
    expect(declaredQueuesFor(false)).toEqual(releaseQueues);
    expect(briefGap(false)?.policy.expireInSeconds).toBe(2040);
  });

  it('differ for a world that searches the web in the claim of the brief queue and nothing else (#895)', () => {
    const on = declaredQueuesFor(true);
    const off = declaredQueuesFor(false);
    expect(on.map((queue) => queue.name)).toEqual(off.map((queue) => queue.name));
    expect(briefGap(true)?.policy.expireInSeconds).toBe(2850);
    expect(on.filter((queue, at) => queue !== off[at]).map((queue) => queue.name)).toEqual(['supply.brief-gap']);
  });
});
