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
import { itemsOf, makeStorySteps, versionOfStep, type StoryModels } from './story-steps.js';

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
    const harness = {
      proposeProduction: ({ run }: { run: { id: string } }) =>
        Promise.resolve({ kind: 'proposed', output: { of: run.id }, attemptId: run.id }),
    } as unknown as ProductionReasoningHarness;
    const steps = makeStorySteps(
      { harness, budget: { requestsPerDay: 1, tokensPerDay: 1 } } as unknown as StoryModels,
      {
        id: '00000000-0000-4000-8000-000000000001',
        planRunId: '00000000-0000-4000-8000-000000000002',
        authority: { scopeId: 'scroll-supply', generation: 1 },
        usedUp: () => Promise.resolve(false),
        lost: () => Promise.resolve(false),
      },
      new AbortController().signal,
    );
    const ask = (number: number) => steps.ask('draft', { system: 'Tell it.', user: String(number), reply: 'json' });
    const first = await ask(1);
    for (let number = 2; number <= STORY_REQUEST_BOUND; number += 1) await ask(number);
    expect(steps.left()).toBe(0);
    await expect(ask(STORY_REQUEST_BOUND + 1)).rejects.toThrow(BoundReached);
    expect(await ask(1)).toBe(first);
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
