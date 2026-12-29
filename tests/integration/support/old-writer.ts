import { afterAll, beforeAll } from 'vitest';
import { OLD_PLANS, type ScrollV3Plan } from '../../../packages/backend/src/modules/content/production/old-plans.js';
import type { makeProduceScroll } from '../../../packages/backend/src/modules/content/production/produce.js';
import { spikePlanV3 } from '../../../packages/backend/src/modules/content/production/spike-v3/plans.js';

/**
 * Lets the writer of the document v3 write these recipes in this file, which it may do for no recipe of the product (D-526). The recorded Orrin
 * reply is written to the Seasons plan, so that is what they get. Call it in a describe body: a test file has a process of its own.
 */
export function planOldScrolls(keys: readonly string[], plan: ScrollV3Plan = spikePlanV3('seasons')): void {
  beforeAll(() => {
    for (const key of keys) OLD_PLANS.set(key, plan);
  });
  afterAll(() => {
    for (const key of keys) OLD_PLANS.delete(key);
  });
}

type Produce = ReturnType<typeof makeProduceScroll>;

/** The production use case that asks the older writer unless a test names another. */
export const asOldWriter =
  (produce: Produce): Produce =>
  (key, dryRun, signal, resume, take, arm = 'minimax') =>
    produce(key, dryRun, signal, resume, take, arm);
