import type { PgBoss } from 'pg-boss';
import { describe, expect, it, vi } from 'vitest';
import { SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, SCROLL_PRODUCTION_V3_VERSION, TOPICS } from '../production/topics.js';
import { makeEnqueueScrollProduction } from './enqueue-production.js';

/** The queue payload carries the writer arm in its production version, and the two writers' takes are two jobs (D-476). */
describe('sending a production job for a writer arm', () => {
  const sent: { name: string; payload: unknown; options: { singletonKey?: string; priority?: number } }[] = [];
  const boss = {
    send: vi.fn((name: string, payload: unknown, options: { singletonKey?: string; priority?: number }) => {
      sent.push({ name, payload, options });
      return Promise.resolve('job-id');
    }),
  } as unknown as PgBoss;
  const recipe = Object.keys(TOPICS)[0] as string;
  const planned = (TOPICS as Record<string, { scrollV3?: unknown }>)[recipe]?.scrollV3 !== undefined;

  it.runIf(planned)(
    'names MiniMax’s version unless the arm is named, and the Sonnet arm’s version when it is',
    async () => {
      const enqueue = makeEnqueueScrollProduction(boss);
      expect(await enqueue(recipe, 1)).toBe('queued');
      expect(await enqueue(recipe, 1, 0, 'anthropic')).toBe('queued');
      expect(sent.map((job) => (job.payload as { policyVersion: string }).policyVersion)).toEqual([
        SCROLL_PRODUCTION_V3_VERSION,
        SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
      ]);
      expect(sent[0]?.options.singletonKey).not.toBe(sent[1]?.options.singletonKey);
      expect(sent.every((job) => job.name === 'content.produce-scroll' && job.options.priority === 0)).toBe(true);
    },
  );
});
