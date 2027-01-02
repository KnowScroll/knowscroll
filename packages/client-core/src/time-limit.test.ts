import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shouldRetryQuery } from './query-client';
import { ANSWER_LIMIT_MS, withinTimeLimit } from './time-limit';

/** A request that only ends when it is aborted, as `fetch` does. */
const hangs = (signal: AbortSignal) =>
  new Promise<string>((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });

describe('a read with a time limit', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('ends at the limit as a lost connection does, so it is tried again', async () => {
    const read = withinTimeLimit(new AbortController().signal, hangs).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS);
    expect(shouldRetryQuery(0, await read)).toBe(true);
  });

  it('leaves no timer behind after an answer, after an error, and when its caller ends it', async () => {
    const signal = new AbortController().signal;
    await expect(withinTimeLimit(signal, () => Promise.resolve('answer'))).resolves.toBe('answer');
    expect(vi.getTimerCount()).toBe(0);

    const refused = new Error('refused');
    await expect(withinTimeLimit(signal, () => Promise.reject(refused))).rejects.toBe(refused);
    expect(vi.getTimerCount()).toBe(0);

    const caller = new AbortController();
    const read = withinTimeLimit(caller.signal, hangs);
    caller.abort();
    await expect(read).rejects.toMatchObject({ name: 'AbortError' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
