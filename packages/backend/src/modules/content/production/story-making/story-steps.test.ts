import { describe, expect, it } from 'vitest';
import type { ProductionReasoningHarness } from '../../../../reasoning/public.js';
import {
  BoundReached,
  STORY_EDITOR_VERSION,
  STORY_WRITER_VERSION,
  SKETCH_CHECK_VERSION,
  THING_MAKER_VERSION,
  WORDS_TO_PICTURES_VERSION,
} from '../story/index.js';
import { STORY_REQUEST_BOUND } from '../topics.js';
import { itemsOf, makeStorySteps, versionOfStep, type StoryModels, type StorySteps } from './story-steps.js';

/** The steps of one delivery of the job, over a harness that is told in each test what it does. */
const delivery = (proposeProduction: (runId: string) => object, usedUp: (runId: string) => boolean = () => false) =>
  makeStorySteps(
    {
      harness: {
        proposeProduction: ({ run }: { run: { id: string } }) => Promise.resolve(proposeProduction(run.id)),
      } as unknown as ProductionReasoningHarness,
      budget: { requestsPerDay: 1, tokensPerDay: 1 },
      wait: () => Promise.resolve(),
    } as unknown as StoryModels,
    {
      id: '00000000-0000-4000-8000-000000000001',
      planRunId: '00000000-0000-4000-8000-000000000002',
      authority: { scopeId: 'scroll-supply', generation: 1 },
      usedUp: (runId) => Promise.resolve(usedUp(runId)),
      lost: () => Promise.resolve(false),
    },
    new AbortController().signal,
  );
const proposed = (runId: string) => ({ kind: 'proposed', output: { of: runId }, attemptId: runId });
const askFrom = (steps: StorySteps, number: number) =>
  steps.ask('draft', { system: 'Tell it.', user: String(number), reply: 'json' });

describe('the steps of a story', () => {
  it('names a repair of the words after the writer, whose rules it is asked with', () => {
    expect(versionOfStep('edit')).toBe(STORY_EDITOR_VERSION);
    expect(versionOfStep('edit-mended')).toBe(STORY_WRITER_VERSION);
    expect(versionOfStep('fit-mended')).toBe(WORDS_TO_PICTURES_VERSION);
    expect(versionOfStep('shorten')).toBe(WORDS_TO_PICTURES_VERSION);
    expect(versionOfStep('mended-fitted')).toBe(STORY_WRITER_VERSION);
    expect(versionOfStep('thing-boat-seen-1-mended')).toBe(THING_MAKER_VERSION);
    expect(versionOfStep('right-sketch-first-p4-0')).toBe(SKETCH_CHECK_VERSION);
    expect(() => versionOfStep('sing')).toThrow('no version');
  });

  it('asks no more than its bound, and still gives the answers it has', async () => {
    const steps = delivery(proposed);
    const ask = (number: number) => askFrom(steps, number);
    const first = await ask(1);
    for (let number = 2; number <= STORY_REQUEST_BOUND; number += 1) await ask(number);
    expect(steps.left()).toBe(0);
    await expect(ask(STORY_REQUEST_BOUND + 1)).rejects.toThrow(BoundReached);
    expect(await ask(1)).toBe(first);
  });

  it('loses no room to a provider that stays away, however many deliveries that takes', async () => {
    const failed = new Set<string>();
    const away = (runId: string) => {
      failed.add(runId);
      return { kind: 'failed', code: 'HTTP_503' };
    };
    for (let day = 1; day <= STORY_REQUEST_BOUND; day += 1)
      await expect(
        askFrom(
          delivery(away, (runId) => failed.has(runId)),
          1,
        ),
      ).rejects.toMatchObject({ kind: 'paused' });
    const back = delivery(proposed, (runId) => failed.has(runId));
    await askFrom(back, 1);
    expect(back.left()).toBe(STORY_REQUEST_BOUND - 1);
    // They are closed with the job all the same.
    expect(back.opened()).toHaveLength(failed.size + 1);
  });

  it('has all its room for the questions of another model, which gets none of the answers of the first', async () => {
    const kept = new Set<string>();
    const first = delivery((runId) => {
      kept.add(runId);
      return proposed(runId);
    });
    for (let number = 1; number <= 80; number += 1) await askFrom(first, number);
    const second = delivery((runId) =>
      kept.has(runId) ? { kind: 'refused', reason: 'request_mismatch' } : proposed(runId),
    );
    for (let number = 1; number <= 80; number += 1) await askFrom(second, number);
    expect(second.left()).toBe(STORY_REQUEST_BOUND - 80);
    expect(second.opened()).toHaveLength(160);
  });

  it('cuts a long question between its lines and loses nothing', () => {
    const text = Array.from({ length: 900 }, (_, index) => `[e${String(index)}] ${'word '.repeat(15)}`).join('\n');
    const items = itemsOf(text);
    expect(items.length).toBeGreaterThan(1);
    expect(items.join('')).toBe(text);
    expect(items.every((item) => item.length <= 32_000)).toBe(true);
    expect(items.slice(1).every((item) => item.startsWith('\n['))).toBe(true);
  });
});
