import { afterEach, describe, expect, it } from 'vitest';
import { isReadingInteractionAllowed } from '../public.js';
import {
  claimSecondsFor,
  produceAnswerQueue,
  produceScrollJob,
  produceScrollQueue,
  produceScrollSingletonKey,
  PRODUCE_ANSWER_CLAIM_SECONDS,
  PRODUCE_SCROLL_CLAIM_SECONDS,
} from './events.js';
import { MINIMAX_REQUEST_TIMEOUT_MAX_MS } from '../../../infrastructure/config/index.js';
import { makeRunScrollProduction } from './job.js';
import { ASK_SUPPORT_BATCH_SENTENCES, ASK_SUPPORT_MAX_BATCHES } from '../domain/ask-support.js';
import {
  codeRecipeWriterRefusalOf,
  MAX_TAKES_PER_RECIPE,
  parseScrollTopic,
  planRefusalOf,
  productionVersionOf,
  REQUEST_BOUND_ASK_ORDER,
  REQUEST_BOUND_PER_TOPIC,
  PRODUCTION_VERSIONS,
  SCROLL_PRODUCTION_V4_VERSION,
  REQUEST_BOUND_V2_PER_TOPIC,
  REQUEST_BOUND_V3_PER_TOPIC,
  REQUEST_BOUND_V3_SUPPORT_CHECKS,
  REQUEST_BOUND_V3_SUPPORT_REPAIR,
  REQUEST_BOUND_V3_WRITER,
  SUPPORT_CHECK_MAX_BATCHES,
  SUPPORT_RECHECK_MAX_BATCHES,
  requestBoundOf,
  SCROLL_PRODUCTION_V2_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
  SCROLL_PRODUCTION_V3_FIRST_VERSION,
  SCROLL_PRODUCTION_V3_FIFTH_VERSION,
  SCROLL_PRODUCTION_V3_FOURTH_VERSION,
  SCROLL_PRODUCTION_V3_SECOND_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
  SCROLL_PRODUCTION_V3_SIXTH_VERSION,
  SCROLL_PRODUCTION_V3_THIRD_VERSION,
  SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
  SCROLL_PRODUCTION_VERSION,
  scrollV3PlanOf,
  TOPICS,
  WRITER_ROLE_IDS,
  writerArmOfVersion,
} from './topics.js';
import { SCROLL_DOCUMENT_V2_SCHEMA_VERSION, SCROLL_DOCUMENT_V3_SCHEMA_VERSION } from '@knowscroll/scroll-model';
import { lineagePairsOf } from './publication-topic.js';
import { WRITER_V2_PROMPT_VERSION } from './writer-v2-version.js';
import { WRITER_V3_PROMPT_VERSION } from './writer-v3-version.js';

/**
 * Gives a recipe the plan a test asks for and nothing else, then puts its own back. The library plans every recipe as a document
 * v3 Scroll since #790, so a test of a v1 recipe takes that plan away first.
 */
const marked: (() => void)[] = [];
type Plans = { scrollV3?: unknown };
function setPlans(key: 'exoplanet-kinds', plans: Plans): void {
  const recipe = TOPICS[key] as Plans;
  const { scrollV3 } = recipe;
  delete recipe.scrollV3;
  Object.assign(recipe, plans);
  marked.push(() => {
    delete recipe.scrollV3;
    Object.assign(recipe, scrollV3 === undefined ? {} : { scrollV3 });
  });
}
/** Makes a recipe a v1 recipe for one test. */
function markV1(key: 'exoplanet-kinds'): void {
  setPlans(key, {});
}
/** Marks a recipe as a document v3 one for one test. */
function markV3(key: 'exoplanet-kinds'): void {
  setPlans(key, {
    scrollV3: { shape: 'mechanism', sections: ['What happens', 'Why it matters'], misconception: { kind: 'none' } },
  });
}
afterEach(() => marked.splice(0).forEach((undo) => undo()));

describe('production versions: a recipe is v1 unless the plan marks it document v3', () => {
  it('keeps a recipe the plan does not mark, and every order, at the v1 production version', () => {
    markV1('exoplanet-kinds');
    expect(SCROLL_PRODUCTION_VERSION).toBe('scroll-production.v14');
    expect(parseScrollTopic('exoplanet-kinds')).toBe('exoplanet-kinds');
    expect(productionVersionOf('exoplanet-kinds')).toBe(SCROLL_PRODUCTION_VERSION);
    expect(productionVersionOf(`order-${'a'.repeat(32)}`)).toBe(SCROLL_PRODUCTION_VERSION);
    expect(produceScrollJob('exoplanet-kinds').policyVersion).toBe(SCROLL_PRODUCTION_VERSION);
  });
});

describe('production versions: a recipe the plan marks document v3', () => {
  it('has no v3 plan for a v1 recipe or an order, and a key-only v3 plan for a stored recipe', () => {
    markV1('exoplanet-kinds');
    expect(scrollV3PlanOf('exoplanet-kinds')).toBeUndefined();
    expect(scrollV3PlanOf(`order-${'a'.repeat(32)}`)).toBeUndefined();
    // A stored recipe is a document v3 recipe (#781): its key alone decides, and says v3.
    expect(scrollV3PlanOf(`gen-${'a'.repeat(32)}`)).toMatchObject({ misconception: { kind: 'none' } });
    expect(productionVersionOf(`gen-${'a'.repeat(32)}`)).toBe(SCROLL_PRODUCTION_V3_VERSION);
    expect(requestBoundOf(`gen-${'a'.repeat(32)}`)).toBe(REQUEST_BOUND_V3_PER_TOPIC);
  });

  it('gives a marked recipe the v3 version, in the job it sends and the job it accepts', async () => {
    markV3('exoplanet-kinds');
    expect(scrollV3PlanOf('exoplanet-kinds')?.shape).toBe('mechanism');
    expect(productionVersionOf('exoplanet-kinds')).toBe(SCROLL_PRODUCTION_V3_VERSION);
    expect(produceScrollJob('exoplanet-kinds', 2)).toMatchObject({
      policyVersion: SCROLL_PRODUCTION_V3_VERSION,
      take: 2,
    });
    const run = makeRunScrollProduction(() => Promise.reject(new Error('CI: a stale job must not produce')), {
      madeToOrderEnabled: true,
    });
    const abort = { signal: new AbortController().signal };
    expect(
      await run({ v: 1, recipe: 'exoplanet-kinds', policyVersion: SCROLL_PRODUCTION_V2_VERSION, take: 1 }, abort),
    ).toEqual({ kind: 'skipped', reason: 'policy_version' });
  });

  it('pairs the v3 writer’s instructions with the v3 production version, so a new writer cannot reuse the old writer’s takes', () => {
    const productionVersionOfWriter: Readonly<Record<string, string>> = {
      'scroll-writer-v3.v1': 'scroll-production-v3.v1',
      'scroll-writer-v3.v2': 'scroll-production-v3.v2',
      'scroll-writer-v3.v3': 'scroll-production-v3.v3',
      'scroll-writer-v3.v4': 'scroll-production-v3.v4',
      // D-450, D-452: plans changed and the writer did not, so the writer of `.v5` ran under `.v5`, `.v6` and `.v7`. A new writer still needs a new version.
      'scroll-writer-v3.v5': 'scroll-production-v3.v7',
      // D-484: the SUPPORT rule and the support repair are a new writer.
      'scroll-writer-v3.v6': 'scroll-production-v3.v8',
      // D-484, amended: the SUPPORT rule asks for the passage's meaning in the writer's own words.
      'scroll-writer-v3.v7': 'scroll-production-v3.v9',
    };
    expect(productionVersionOfWriter[WRITER_V3_PROMPT_VERSION]).toBe(SCROLL_PRODUCTION_V3_VERSION);
    // A production version ran one writer only: a later writer must not take `.v6`, `.v7`, `.v8` or `.v9`, which an earlier writer already ran under.
    const versions = Object.values(productionVersionOfWriter);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('moved to v9 with the own-words SUPPORT rule, and no job is made at the first eight versions (D-438, D-441, D-444, D-445, D-450, D-452, D-484)', () => {
    expect([WRITER_V3_PROMPT_VERSION, SCROLL_PRODUCTION_V3_VERSION]).toEqual([
      'scroll-writer-v3.v7',
      'scroll-production-v3.v9',
    ]);
    expect(SCROLL_PRODUCTION_V3_EIGHTH_VERSION).toBe('scroll-production-v3.v8');
    expect(SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION).toBe('scroll-production-v3.v8.sonnet');
    expect(SCROLL_PRODUCTION_V3_SEVENTH_VERSION).toBe('scroll-production-v3.v7');
    expect(SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION).toBe('scroll-production-v3.v7.sonnet');
    expect(SCROLL_PRODUCTION_V3_FIRST_VERSION).toBe('scroll-production-v3.v1');
    expect(SCROLL_PRODUCTION_V3_SECOND_VERSION).toBe('scroll-production-v3.v2');
    expect(SCROLL_PRODUCTION_V3_THIRD_VERSION).toBe('scroll-production-v3.v3');
    expect(SCROLL_PRODUCTION_V3_FOURTH_VERSION).toBe('scroll-production-v3.v4');
    expect(SCROLL_PRODUCTION_V3_FIFTH_VERSION).toBe('scroll-production-v3.v5');
    expect(SCROLL_PRODUCTION_V3_SIXTH_VERSION).toBe('scroll-production-v3.v6');
    markV3('exoplanet-kinds');
    for (const earlier of [
      SCROLL_PRODUCTION_V3_FIRST_VERSION,
      SCROLL_PRODUCTION_V3_SECOND_VERSION,
      SCROLL_PRODUCTION_V3_THIRD_VERSION,
      SCROLL_PRODUCTION_V3_FOURTH_VERSION,
      SCROLL_PRODUCTION_V3_FIFTH_VERSION,
      SCROLL_PRODUCTION_V3_SIXTH_VERSION,
      SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
      SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION,
      SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
      SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION,
    ]) {
      expect(productionVersionOf('exoplanet-kinds')).not.toBe(earlier);
      expect(PRODUCTION_VERSIONS).not.toContain(earlier);
    }
    expect(produceScrollJob('exoplanet-kinds', 1).policyVersion).toBe(SCROLL_PRODUCTION_V3_VERSION);
  });

  it('keeps the lineage of a revision written at v1 to v8: its job and prompt pair is accepted next to the current one (D-445, D-450, D-452, D-484)', () => {
    markV3('exoplanet-kinds');
    expect(lineagePairsOf('exoplanet-kinds', SCROLL_DOCUMENT_V3_SCHEMA_VERSION)).toEqual([
      ['scroll-production-v3.v9', 'scroll-writer-v3.v7'],
      ['scroll-production-v3.v1', 'scroll-writer-v3.v1'],
      ['scroll-production-v3.v2', 'scroll-writer-v3.v2'],
      ['scroll-production-v3.v3', 'scroll-writer-v3.v3'],
      ['scroll-production-v3.v4', 'scroll-writer-v3.v4'],
      ['scroll-production-v3.v5', 'scroll-writer-v3.v5'],
      ['scroll-production-v3.v6', 'scroll-writer-v3.v5'],
      ['scroll-production-v3.v7', 'scroll-writer-v3.v5'],
      // The Sonnet arm (D-477) ran the `.v5` writer under `.v7.sonnet` and runs the current writer under its own version.
      ['scroll-production-v3.v7.sonnet', 'scroll-writer-v3.v5'],
      // `.v8` and `.v8.sonnet` ran the `.v6` writer (the SUPPORT rule before its own-words amendment); the current pair is `.v9` and `.v9.sonnet` with `.v7`.
      ['scroll-production-v3.v8', 'scroll-writer-v3.v6'],
      ['scroll-production-v3.v8.sonnet', 'scroll-writer-v3.v6'],
      ['scroll-production-v3.v9.sonnet', 'scroll-writer-v3.v7'],
    ]);
    // The pairs are never mixed: a job of one version does not vouch for the prompt of another. `.v6` and `.v7` ran the `.v5` writer (D-450, D-452).
    const accepts = (production: string, prompt: string): boolean =>
      lineagePairsOf('exoplanet-kinds', SCROLL_DOCUMENT_V3_SCHEMA_VERSION).some(
        ([policy, version]) => policy === production && version === prompt,
      );
    for (const version of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9'])
      for (const other of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7'])
        expect(accepts(`scroll-production-v3.${version}`, `scroll-writer-v3.${other}`), `${version} ${other}`).toBe(
          version === 'v6' || version === 'v7'
            ? other === 'v5'
            : version === 'v8'
              ? other === 'v6'
              : version === 'v9'
                ? other === 'v7'
                : version === other,
        );
    // A version that never existed is not accepted.
    expect(accepts('scroll-production-v3.v10', 'scroll-writer-v3.v10')).toBe(false);
  });

  it('accepts only the current pair for a recipe the plan does not mark document v3; a stored v2 document names the v2 writer’s prompt', () => {
    markV1('exoplanet-kinds');
    expect(lineagePairsOf('exoplanet-kinds', SCROLL_DOCUMENT_V2_SCHEMA_VERSION).map(([, prompt]) => prompt)).toEqual([
      WRITER_V2_PROMPT_VERSION,
    ]);
    expect(lineagePairsOf('exoplanet-kinds', SCROLL_DOCUMENT_V3_SCHEMA_VERSION)).toHaveLength(1);
  });

  it('is a version a job row may carry, and bounds a take like v2, inside the claim a production delivery holds', () => {
    expect(PRODUCTION_VERSIONS).toContain(SCROLL_PRODUCTION_V3_VERSION);
    expect(PRODUCTION_VERSIONS).toContain(SCROLL_PRODUCTION_V4_VERSION);
    expect(new Set(PRODUCTION_VERSIONS).size).toBe(5);
    expect(PRODUCTION_VERSIONS).toContain(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION);
    // The support repair (D-484) lifted the bound from a v2 take's six: the writer run, the repair's run and the two support checks.
    expect(REQUEST_BOUND_V3_PER_TOPIC).toBe(
      REQUEST_BOUND_V3_WRITER + REQUEST_BOUND_V3_SUPPORT_REPAIR + REQUEST_BOUND_V3_SUPPORT_CHECKS,
    );
    expect(REQUEST_BOUND_V3_PER_TOPIC).toBe(
      3 + 2 + (SUPPORT_CHECK_MAX_BATCHES + 1) + (SUPPORT_RECHECK_MAX_BATCHES + 1),
    );
    expect(REQUEST_BOUND_V3_PER_TOPIC).toBe(16);
    expect(claimSecondsFor(REQUEST_BOUND_V3_PER_TOPIC)).toBeLessThanOrEqual(PRODUCE_SCROLL_CLAIM_SECONDS);
    markV3('exoplanet-kinds');
    expect(requestBoundOf('exoplanet-kinds')).toBe(REQUEST_BOUND_V3_PER_TOPIC);
  });

  it('refuses a v3 plan whose misconception source no person has reviewed, as for v2', () => {
    markV3('exoplanet-kinds');
    const recipe = TOPICS['exoplanet-kinds'] as { scrollV3?: { misconception: unknown } };
    if (recipe.scrollV3 === undefined) throw new Error('CI: the recipe was just marked');
    recipe.scrollV3.misconception = {
      kind: 'myth',
      claim: 'A CI fixture claim, never product content.',
      source: { label: 'CI fixture label', reviewed: false },
    };
    expect(planRefusalOf('exoplanet-kinds')).toBe('misconception_source_unreviewed');
  });

  it('refuses a code recipe with no document v3 plan, because the document v3 writer is the only writer (#818)', () => {
    expect(codeRecipeWriterRefusalOf('exoplanet-kinds', {})).toBe('recipe_plan_not_v3');
    expect(codeRecipeWriterRefusalOf('exoplanet-kinds', { scrollV3: {} })).toBeUndefined();
    // A stored recipe has its own refusal, and an order is refused by the job, not by the plan.
    expect(codeRecipeWriterRefusalOf(`gen-${'a'.repeat(8)}`, {})).toBeUndefined();
    expect(codeRecipeWriterRefusalOf(`order-${'a'.repeat(32)}`, {})).toBeUndefined();
  });
});

describe('what a call reports', () => {
  it('lets a call report that it was locked in or revealed, and nothing else', () => {
    expect(isReadingInteractionAllowed('call_it', 'locked')).toBe(true);
    expect(isReadingInteractionAllowed('final_call', 'revealed')).toBe(true);
    expect(isReadingInteractionAllowed('call_it', 'option-selected')).toBe(false);
    expect(isReadingInteractionAllowed('stop', 'locked')).toBe(false);
    expect(isReadingInteractionAllowed('diagram', 'frame-changed')).toBe(true);
  });
});

describe('takes are counted per production version, so a writer bump gives new ones (D-197)', () => {
  /** Each v2 writer version and the production version that goes with it. Adding a writer version without a row fails. */
  const PRODUCTION_VERSION_OF_WRITER: Readonly<Record<string, string>> = {
    'scroll-writer.v16': 'scroll-production.v15',
    'scroll-writer.v17': 'scroll-production.v17',
    'scroll-writer.v18': 'scroll-production.v18',
    'scroll-writer.v19': 'scroll-production.v19',
    'scroll-writer.v20': 'scroll-production.v20',
    'scroll-writer.v21': 'scroll-production.v21',
    'scroll-writer.v22': 'scroll-production.v22',
  };

  it('pairs the v2 writer’s instructions with the v2 production version, so a new writer cannot reuse the old writer’s takes', () => {
    expect(PRODUCTION_VERSION_OF_WRITER[WRITER_V2_PROMPT_VERSION]).toBe(SCROLL_PRODUCTION_V2_VERSION);
  });

  it('allows three takes of a recipe per version and bounds a take, so paid production cannot loop', () => {
    expect(MAX_TAKES_PER_RECIPE).toBe(3);
    // Two writer requests (the first draft with one repair, from the validator or the answer check) and
    // the checker once for each of the two drafts, with one repair each, at most.
    expect(REQUEST_BOUND_V2_PER_TOPIC).toBe(2 + 2 * 2);
    expect(REQUEST_BOUND_PER_TOPIC).toBe(2);
  });

  it('reports the bound of the recipe asked about: sixteen for a library recipe, fourteen for the answer to a question, two for every other', () => {
    expect(requestBoundOf('seasons')).toBe(REQUEST_BOUND_V3_PER_TOPIC);
    markV1('exoplanet-kinds');
    expect(requestBoundOf('exoplanet-kinds')).toBe(REQUEST_BOUND_PER_TOPIC);
    const order = `order-${'a'.repeat(32)}` as const;
    // An order’s key does not say what it answers: the caller that read the order says so.
    expect(requestBoundOf(order)).toBe(REQUEST_BOUND_PER_TOPIC);
    expect(requestBoundOf(order, 'what_if')).toBe(REQUEST_BOUND_PER_TOPIC);
    expect(requestBoundOf(order, 'perspective')).toBe(REQUEST_BOUND_PER_TOPIC);
    expect(requestBoundOf(order, 'question')).toBe(REQUEST_BOUND_ASK_ORDER);
  });

  it('counts the support check inside an ask order’s bound: the writer and its repair, the revision a support check earns and its repair for a copied passage, and for each of the two drafts its batches of sentences and one repair of an unusable reply in the check (D-250, D-267, D-297)', () => {
    expect(ASK_SUPPORT_BATCH_SENTENCES).toBe(10);
    expect(ASK_SUPPORT_MAX_BATCHES).toBe(4);
    expect(REQUEST_BOUND_ASK_ORDER).toBe(2 + 1 + 1 + 2 * (ASK_SUPPORT_MAX_BATCHES + 1));
    expect(REQUEST_BOUND_ASK_ORDER).toBe(14);
    // The longest answer a take checks is four batches of ten sentences; the real answers of the 1 Nov check had 21.
    expect(Math.ceil(21 / ASK_SUPPORT_BATCH_SENTENCES)).toBeLessThanOrEqual(ASK_SUPPORT_MAX_BATCHES);
  });
});

describe('the production version of an order (D-250)', () => {
  it('keeps the library’s production version, because an order has one job a take and its key is its own', () => {
    expect(productionVersionOf(`order-${'a'.repeat(32)}`)).toBe(SCROLL_PRODUCTION_VERSION);
  });
});

describe('how long a production delivery may hold its claim (D-198, D-267, D-297)', () => {
  /**
   * The reasoning README's rule for a job that calls `propose`: each request waits 10 s for the quota preflight, up to
   * its deadline and 10 s for the two scope locks. Written out again, so the queues cannot drift from it by editing the
   * constants they are derived from; 180 s is the margin for the research and the database steps of a take.
   */
  const claimNeeded = (requests: number, deadlineSeconds: number): number =>
    requests * (10 + deadlineSeconds + 10) + 180;
  const deadlineSeconds = MINIMAX_REQUEST_TIMEOUT_MAX_MS / 1000;

  it('gives a library recipe the claim of its sixteen requests, at the largest timeout (D-484)', () => {
    expect(deadlineSeconds).toBe(300);
    expect(PRODUCE_SCROLL_CLAIM_SECONDS).toBe(claimNeeded(16, deadlineSeconds));
    expect(PRODUCE_SCROLL_CLAIM_SECONDS).toBe(5300);
    expect(produceScrollQueue.policy.expireInSeconds).toBe(5300);
  });

  it('holds the claim for the writer, its repair for support and both checks one after the other (D-484)', () => {
    // The writer run (3), the support repair run (2), the first check (6 batches and the harness repair) and the second (3 and its repair).
    const worst =
      REQUEST_BOUND_V3_WRITER +
      REQUEST_BOUND_V3_SUPPORT_REPAIR +
      SUPPORT_CHECK_MAX_BATCHES +
      1 +
      SUPPORT_RECHECK_MAX_BATCHES +
      1;
    expect(worst).toBe(REQUEST_BOUND_V3_PER_TOPIC);
    expect(produceScrollQueue.policy.expireInSeconds).toBeGreaterThanOrEqual(claimNeeded(worst, deadlineSeconds));
  });

  it('holds the claim of a library take for the document v3 writer’s three requests: the writer and its two repairs (D-445)', () => {
    // One more paid request than before the second repair; the claim is sized by the take's bound, which holds it with room to spare.
    expect(REQUEST_BOUND_V3_WRITER).toBe(1 + 2);
    expect(REQUEST_BOUND_V3_WRITER).toBeLessThanOrEqual(REQUEST_BOUND_V3_PER_TOPIC);
    expect(claimNeeded(REQUEST_BOUND_V3_WRITER, deadlineSeconds)).toBe(1140);
    expect(claimNeeded(REQUEST_BOUND_V3_WRITER, deadlineSeconds)).toBeLessThanOrEqual(PRODUCE_SCROLL_CLAIM_SECONDS);
    expect(claimSecondsFor(REQUEST_BOUND_V3_WRITER)).toBe(claimNeeded(REQUEST_BOUND_V3_WRITER, deadlineSeconds));
    expect(produceScrollQueue.policy.expireInSeconds).toBeGreaterThanOrEqual(
      claimNeeded(REQUEST_BOUND_V3_WRITER, deadlineSeconds),
    );
  });

  it('gives the answer to a question, on a queue of its own, the claim of its fourteen requests', () => {
    expect(produceAnswerQueue.name).toBe('content.produce-answer');
    expect(PRODUCE_ANSWER_CLAIM_SECONDS).toBe(claimNeeded(14, deadlineSeconds));
    expect(PRODUCE_ANSWER_CLAIM_SECONDS).toBe(4660);
    expect(produceAnswerQueue.policy.expireInSeconds).toBe(4660);
  });

  it('keeps the two queues alike in everything but the claim, so the same consumer serves both', () => {
    const { expireInSeconds: scrollClaim, ...scrollPolicy } = produceScrollQueue.policy;
    const { expireInSeconds: answerClaim, ...answerPolicy } = produceAnswerQueue.policy;
    expect(answerPolicy).toEqual(scrollPolicy);
    expect(answerClaim).not.toBe(scrollClaim);
    expect(produceAnswerQueue.payload).toBe(produceScrollQueue.payload);
    expect(produceAnswerQueue.exclusive).toBe(produceScrollQueue.exclusive);
  });
});

describe('the Sonnet writer arm of the production version (D-477)', () => {
  it('is the current version with its own suffix, so the writer is part of the job identity and a recipe has takes per arm', () => {
    markV3('exoplanet-kinds');
    expect(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION).toBe('scroll-production-v3.v9.sonnet');
    // The harness bounds a run's policy version at 32 characters and the job payload at 64.
    expect(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION.length).toBeLessThanOrEqual(32);
    expect(productionVersionOf('exoplanet-kinds')).toBe(SCROLL_PRODUCTION_V3_VERSION);
    expect(productionVersionOf('exoplanet-kinds', 'minimax')).toBe(SCROLL_PRODUCTION_V3_VERSION);
    expect(productionVersionOf('exoplanet-kinds', 'anthropic')).toBe(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION);
    expect(produceScrollJob('exoplanet-kinds', 1).policyVersion).toBe(SCROLL_PRODUCTION_V3_VERSION);
    expect(produceScrollJob('exoplanet-kinds', 2, 'anthropic')).toEqual({
      v: 1,
      recipe: 'exoplanet-kinds',
      policyVersion: SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
      take: 2,
    });
    // The queue keeps one job per recipe, version and take: the two writers' takes never share one.
    expect(produceScrollSingletonKey(produceScrollJob('exoplanet-kinds', 1, 'anthropic'))).not.toBe(
      produceScrollSingletonKey(produceScrollJob('exoplanet-kinds', 1)),
    );
  });

  it('names the arm from the job version, and has an arm for a document v3 recipe only', () => {
    expect(writerArmOfVersion(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION)).toBe('anthropic');
    for (const version of [SCROLL_PRODUCTION_V3_VERSION, SCROLL_PRODUCTION_VERSION, SCROLL_PRODUCTION_V2_VERSION])
      expect(writerArmOfVersion(version)).toBe('minimax');
    markV1('exoplanet-kinds');
    expect(productionVersionOf('exoplanet-kinds', 'anthropic')).toBe(SCROLL_PRODUCTION_VERSION);
  });

  it('counts the Sonnet writer under a role id of its own, and keeps MiniMax’s unchanged', () => {
    expect(WRITER_ROLE_IDS).toEqual({
      minimax: 'content.scroll-writer',
      anthropic: 'content.scroll-writer.anthropic',
    });
  });

  it('is skipped by a worker that does not hold the arm, runs where it does, and never produces for a version that is not the recipe’s', async () => {
    markV3('exoplanet-kinds');
    const job = produceScrollJob('exoplanet-kinds', 1, 'anthropic');
    const abort = { signal: new AbortController().signal };
    const produced: unknown[][] = [];
    const produce = (...args: unknown[]) => {
      produced.push(args);
      return Promise.resolve({ outcome: 'published' } as never);
    };
    const without = makeRunScrollProduction(produce, { madeToOrderEnabled: true });
    expect(await without(job, abort)).toEqual({ kind: 'skipped', reason: 'writer_unavailable' });
    expect(produced).toHaveLength(0);
    const holding = makeRunScrollProduction(produce, { madeToOrderEnabled: true, anthropicWriterEnabled: true });
    expect(await holding(job, abort)).toMatchObject({ kind: 'finished' });
    expect(produced).toEqual([['exoplanet-kinds', false, abort.signal, true, 1, 'anthropic']]);
    expect(await holding(produceScrollJob('exoplanet-kinds', 2), abort)).toMatchObject({ kind: 'finished' });
    expect(produced.at(-1)?.at(-1)).toBe('minimax');
    // An arm job for a recipe that is not a document v3 recipe names a version that recipe does not have.
    markV1('exoplanet-kinds');
    expect(
      await holding(
        { v: 1, recipe: 'exoplanet-kinds', policyVersion: SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, take: 1 },
        abort,
      ),
    ).toEqual({ kind: 'skipped', reason: 'policy_version' });
  });
});
